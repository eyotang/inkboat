import test from "node:test";
import assert from "node:assert/strict";
import { createRepository } from "../src/persistence/repository.ts";
import { initial } from "../src/core/library.ts";
function fixture(fault = () => {}, dataDir = "/test") {
  const files = new Map(),
    events = [];
  const disk = {
    fingerprint: (raw) => raw,
    dataDir,
    storage: {
      getItem: async (k) => files.get(k) ?? null,
      setItem: async (k, v) => {
        fault(k, v);
        files.set(k, v);
      },
      removeItem: async (k) => files.delete(k),
    },
    readText: async (path) => files.get(path),
    atomic: async (k, v) => {
      fault(k, v);
      files.set(k, v);
    },
  };
  const repo = createRepository(disk, (s) => events.push(s));
  return { repo, files, events };
}
const old = JSON.stringify(initial()),
  updated = initial();
updated.books[0].name = "更新";
const raw = JSON.stringify(updated);
test("ZIP pointer failure cannot publish or replace primary", async () => {
  const { repo, files } = fixture((k) => {
    if (k === "library.v1") throw Error("quota");
  });
  files.set("library.v1", old);
  let published = false;
  await assert.rejects(
    repo.commit(old, raw, await repo.snapshot(old), () => (published = true)),
    /quota/,
  );
  assert.equal(published, false);
  assert.equal(files.get(repo.mainPath), old);
  assert.deepEqual((await repo.load()).data, JSON.parse(old));
});
test("newer edit during backup must win both writes", async () => {
  let triggered = false;
  const { repo, files } = fixture((k) => {
    if (k.endsWith("recovery.json") && !triggered) {
      triggered = true;
      repo.save(raw);
    }
  });
  repo.save(old);
  await repo.drain();
  assert.equal(files.get(repo.mainPath), raw);
  assert.equal(await repo.readCopy(), raw);
});
test("storage quota failure never reports saved without dataDir", async () => {
  const { repo, events, files } = fixture(() => {
    throw Error("quota");
  }, null);
  repo.save(raw);
  await repo.drain();
  assert.deepEqual(events, ["保存中", "保存失败，请复制备份"]);
  assert.equal(files.size, 0);
});
test("failed in-flight primary blocks ZIP publication before pointer write until retry", async () => {
  let armed = false,
    pointers = 0;
  const { repo, files, events } = fixture((k) => {
    if (armed && k === "library.v1") {
      pointers++;
      throw Error("pointer");
    }
    if (armed && k === repo.mainPath) throw Error("primary");
  });
  repo.save(old);
  await repo.drain();
  armed = true;
  repo.save(raw);
  const { UnsavedRevision } = await import("../src/persistence/repository.ts");
  await assert.rejects(
    repo.commit(raw, old, "", () => assert.fail()),
    UnsavedRevision,
  );
  assert.equal(pointers, 0);
  assert.equal((await repo.drain()).primary, "failed");
  assert.equal(events.at(-1), "保存失败，请复制备份");
  assert.equal(files.get(repo.mainPath), old);
  assert.equal(await repo.readCopy(), old);
  armed = false;
  repo.save(raw);
  assert.equal((await repo.drain()).copy, "saved");
  assert.equal(files.get(repo.mainPath), raw);
  assert.equal(await repo.readCopy(), raw);
});
test("copy failure remains visible when restore pointer subsequently fails", async () => {
  let broken = false;
  const { repo, events } = fixture((k) => {
    if (k.endsWith("recovery.json")) {
      broken = true;
      throw Error("copy");
    }
    if (broken && k === "library.v1") throw Error("pointer");
  });
  repo.save(raw);
  await assert.rejects(
    repo.commit(raw, old, "", () => assert.fail()),
    /pointer/,
  );
  const result = await repo.drain();
  assert.equal(result.primary, "saved");
  assert.equal(result.copy, "failed");
  assert.equal(events.at(-1), "主文件已写入，副本写入失败");
});
test("不同但有效且没有修订证据时禁止覆盖，切换前复核并双存档", async () => {
  const { repo, files } = fixture();
  files.set("library.v1", "@file");
  const path = "/test/inkboat-recovery.json";
  files.set(repo.mainPath, old);
  files.set(path, raw);
  const { conflict } = await repo.load();
  assert.deepEqual(conflict, { main: old, backup: raw });
  assert.equal(files.get(path), raw);
  files.set(path, old);
  await assert.rejects(
    repo.resolveConflict(conflict, "backup", () => assert.fail()),
    /变化/,
  );
  files.set(path, raw);
  const other = await repo.resolveConflict(conflict, "backup", (data) =>
    assert.deepEqual(data, updated),
  );
  assert.equal(files.get(other), old);
  assert.equal(files.get(repo.mainPath), raw);
  assert.equal(files.get(path), raw);
});
test("副本失败不重试，冷启动核验写前摘要后修复，两次失败仍保留旧副本", async () => {
  let broken = false;
  const { files, repo } = fixture((k) => {
    if (broken && k.endsWith("recovery.json")) throw Error();
  });
  repo.save(old);
  await repo.drain();
  broken = true;
  repo.save(raw);
  await repo.drain();
  const prior = await repo.readCopy();
  for (let i = 0; i < 2; i++) {
    const result = await repo.load();
    assert.match(result.status, /副本写入失败/);
    assert.equal(await repo.readCopy(), prior);
  }
  broken = false;
  assert.equal((await repo.load()).status, "已保存");
  assert.equal(files.get(repo.mainPath), raw);
  assert.equal(await repo.readCopy(), raw);
});
test("主文件损坏时以唯一有效副本修复，双损坏不修改", async () => {
  const { files, repo } = fixture();
  files.set("library.v1", "@file");
  files.set("library.v1.backup", "@file");
  files.set(repo.mainPath, "{");
  const path = "/test/inkboat-recovery.json";
  files.set(path, raw);
  assert.equal((await repo.load()).status, "已恢复备份");
  assert.equal(files.get(repo.mainPath), raw);
  files.set(repo.mainPath, "{");
  files.set(path, "!");
  await assert.rejects(repo.load());
  assert.equal(files.get(repo.mainPath), "{");
  assert.equal(files.get(path), "!");
});
test("slow replica cannot announce success early, including retry and superseding edits", async () => {
  const { repo, files, events } = fixture();
  repo.save(old);
  await repo.drain();
  let release,
    fail = false;
  const disk = {
    dataDir: "/test",
    fingerprint: (s) => s,
    readText: async (k) => files.get(k),
    storage: {
      getItem: async (k) => files.get(k) ?? null,
      setItem: async (k, v) => files.set(k, v),
      removeItem: async (k) => files.delete(k),
    },
    atomic: async (k, v) => {
      if (k === "/test/inkboat-recovery.json" && v === raw) {
        await new Promise((r) => (release = r));
        if (fail) throw Error("replica");
      }
      files.set(k, v);
    },
  };
  const start = Date.now();
  const writer = createRepository(disk, (s) => {
    events.push(s);
    console.log(
      Date.now() - start,
      s,
      "mainUpdated",
      files.get(repo.mainPath) === raw,
      "copyUpdated",
      files.get("/test/inkboat-recovery.json") === raw,
    );
  });
  await writer.load();
  writer.save(raw);
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(files.get(repo.mainPath), raw);
  assert.equal(files.get("/test/inkboat-recovery.json"), old);
  assert.equal(events.at(-1), "主文件已写入，正在写入副本");
  const snapshot = new Map(files);
  fail = true;
  release();
  await writer.drain();
  assert.equal(events.at(-1), "主文件已写入，副本写入失败");
  fail = false;
  writer.save(raw);
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(events.at(-1), "主文件已写入，正在写入副本");
  writer.save(old);
  release();
  await writer.drain();
  assert.equal(files.get(repo.mainPath), old);
  assert.equal(files.get("/test/inkboat-recovery.json"), old);
  writer.save(raw);
  await new Promise((r) => setTimeout(r, 350));
  release();
  await writer.drain();
  assert.equal(events.at(-1), "已保存");
  assert.equal(files.get("/test/inkboat-recovery.json"), raw);
  const reboot = fixture();
  for (const [k, v] of snapshot) reboot.files.set(k, v);
  assert.equal((await reboot.repo.load()).data.books[0].name, "更新");
  assert.equal(reboot.files.get("/test/inkboat-recovery.json"), raw);
});
test("无目录异稿合并失败不动两键，重试副写失败，重启按意图修复不重复", async () => {
  const main = "library.v1",
    copy = main + ".backup";
  let fail = main;
  const { files, repo, events } = fixture((k) => {
    if (k === fail) throw Error("quota");
  }, null);
  files.set(main, old);
  files.set(copy, raw);
  const { conflict } = await repo.load();
  let active;
  const resolve = () =>
    repo.resolveConflict(conflict, "backup", (v) => (active = v));
  await assert.rejects(resolve, /quota/);
  assert.equal(active, undefined);
  assert.equal(files.get(main), old);
  assert.equal(files.get(copy), raw);
  fail = copy;
  await resolve();
  assert.equal(active.books.length, 2);
  assert.equal(active.books[0].name, "更新");
  assert.equal(files.get(copy), raw);
  assert.equal(events.at(-1), "主文件已写入，副本写入失败");
  const cold = fixture(() => {}, null);
  for (const [k, v] of files) cold.files.set(k, v);
  const result = await cold.repo.load();
  assert.equal(result.data.books.length, 2);
  assert.equal(result.conflict, undefined);
  assert.equal(cold.files.get(copy), cold.files.get(main));
  assert.equal(result.status, "已保存");
});
test("单键缺副本必须回读验证，异常写入不报已保存", async () => {
  for (const mode of ["ok", "quota", "ignored"]) {
    const files = new Map([["library.v1", old]]),
      events = [];
    const repo = createRepository(
      {
        dataDir: null,
        fingerprint: (s) => s,
        storage: {
          getItem: async (k) => files.get(k) ?? null,
          setItem: async (k, v) => {
            assert.equal(k, "library.v1.backup");
            if (mode === "quota") throw Error("quota");
            if (mode === "ok") files.set(k, v);
          },
          removeItem: async (k) => files.delete(k),
        },
      },
      (s) => events.push(s),
    );
    const result = await repo.load();
    console.log(
      mode,
      events,
      result.status,
      files.get("library.v1.backup") === old,
    );
    assert.equal(files.get("library.v1"), old);
    assert.ok(events.some((x) => x.includes("仅有主稿")));
    assert.equal(
      result.status,
      mode === "ok" ? "已保存" : "仅有主稿，副本写入失败，请重试保存",
    );
  }
});
test("无目录副本重试中续写，迟到成功与失败都不能覆盖新稿", async () => {
  for (const late of ["pass", "fail", "retry-only"]) {
    let resolve, started;
    const delay = new Promise((r) => (resolve = r)),
      waiting = new Promise((r) => (started = r));
    const files = new Map([["library.v1", old]]),
      events = [];
    let n = 0;
    const storage = {
      getItem: async (k) => files.get(k) ?? null,
      setItem: async (k, v) => {
        if (k === "library.v1.backup") {
          if (++n === 1) throw Error("full");
          if (n === 2) {
            started();
            await delay;
            if (late === "fail") throw Error("offline");
          }
        }
        files.set(k, v);
      },
      removeItem: async (k) => files.delete(k),
    };
    const disk = { dataDir: null, fingerprint: (s) => s, storage };
    const repo = createRepository(disk, (s) => events.push(s));
    assert.match((await repo.load()).status, /仅有主稿/);
    assert.equal(repo.retrySingle(), true);
    await waiting;
    if (late !== "retry-only") repo.save(raw);
    resolve();
    const result = await repo.drain();
    assert.equal(result.copy, "saved");
    const expected = late === "retry-only" ? old : raw;
    assert.equal(files.get("library.v1"), expected);
    assert.equal(files.get("library.v1.backup"), expected);
    assert.equal(
      (await createRepository(disk, () => {}).load()).status,
      "已保存",
    );
    console.log(late, events, "reopen", JSON.parse(expected).books[0].name);
  }
});

test("副本重试拒绝变化的主稿，新编辑优先于旧恢复任务", async () => {
  let fail = true;
  const { files, repo } = fixture((k) => {
    if (fail && k.endsWith("recovery.json")) throw Error();
  });
  files.set("library.v1", old);
  const result = await repo.commit(old, raw, "", () => {});
  assert.equal(result.copy, "failed");
  files.set(repo.mainPath, old);
  fail = false;
  await repo.retryRestoredCopy();
  assert.equal((await repo.drain()).copy, "failed");
  assert.equal(files.get("/test/inkboat-recovery.json"), undefined);
  repo.save(old);
  await repo.retryRestoredCopy();
  assert.equal((await repo.drain()).copy, "saved");
  assert.equal(await repo.readCopy(), old);
});
