import test from "node:test";
import assert from "node:assert/strict";
import { createRepository } from "../src/persistence/repository.ts";
import { initial } from "../src/core/library.ts";
function fixture(fault = () => {}, dataDir = "/test") {
  const files = new Map(),
    events = [];
  const disk = {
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
  assert.equal(events.at(-1), "已保存 · 副本写入失败");
});
