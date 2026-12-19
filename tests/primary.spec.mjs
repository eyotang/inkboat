import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { createRepository } from "../src/persistence/repository.ts";
import { initial, decode } from "../src/core/library.ts";
const main = "library.v1",
  copy = main + ".backup";
function raw(body) {
  const data = initial();
  data.books[0].chapters[0].body = body;
  return JSON.stringify(data);
}
const body = (text) => decode(text).books[0].chapters[0].body;
for (const retry of [false, true])
  for (const failure of ["silent", "throw", "ok"]) {
    test(
      (retry ? "单主稿重试中" : "正常双份") + "续写 " + failure,
      async () => {
        const files = new Map([[main, raw("甲")]]);
        if (!retry) files.set(copy, files.get(main));
        let mode = failure,
          attempt = 0;
        const entered = Promise.withResolvers(),
          paused = Promise.withResolvers();
        const storage = {
          getItem: async (k) => files.get(k) ?? null,
          removeItem: async (k) => files.delete(k),
          setItem: async (k, v) => {
            if (k === copy && retry) {
              if (++attempt === 1) throw Error("full");
              if (attempt === 2) {
                entered.resolve();
                await paused.promise;
              }
            }
            if (k === main && mode === "silent") return;
            if (k === main && mode === "throw") throw Error("full");
            files.set(k, v);
          },
        };
        const disk = { storage, dataDir: null, fingerprint: (s) => s },
          events = [];
        const start = Date.now();
        const repo = createRepository(disk, (s) =>
          events.push([Date.now() - start, s]),
        );
        await repo.load();
        if (retry) {
          assert.equal(repo.retrySingle(), true);
          await entered.promise;
        }
        const input = raw("甲乙");
        repo.save(input);
        paused.resolve();
        const result = await repo.drain();
        await delay(275);
        const cold = await createRepository(disk, () => {}).load();
        console.log(
          retry,
          failure,
          events.at(-1),
          body(files.get(main)),
          body(files.get(copy)),
          cold.status,
        );
        assert.equal(result.primary, failure === "ok" ? "saved" : "failed");
        assert.equal(
          events.at(-1)[1],
          failure === "ok" ? "已保存" : "保存失败，请复制备份",
        );
        assert.equal(files.get(main), failure === "ok" ? input : raw("甲"));
        assert.equal(files.get(copy), files.get(main));
        assert.equal(cold.status, "已保存");
        mode = "ok";
        repo.save(input);
        await repo.drain();
        await delay(275);
        assert.equal(files.get(main), input);
        assert.equal(files.get(copy), input);
        assert.equal(events.at(-1)[1], "已保存");
        assert.equal(
          (await createRepository(disk, () => {}).load()).data.books[0]
            .chapters[0].body,
          "甲乙",
        );
      },
    );
  }

test("主键回读暂停时新修订独占副本", async () => {
  const files = new Map([
    [main, raw("甲")],
    [copy, raw("甲")],
  ]);
  const entered = Promise.withResolvers(),
    resume = Promise.withResolvers(),
    copies = [];
  const second = raw("甲乙"),
    latest = raw("甲乙丙");
  const storage = {
    getItem: async (k) => {
      const value = files.get(k);
      if (k === main && value === second) {
        entered.resolve();
        await resume.promise;
      }
      return value ?? null;
    },
    setItem: async (k, v) => {
      files.set(k, v);
      if (k === copy) copies.push(v);
    },
    removeItem: async (k) => files.delete(k),
  };
  const disk = { storage, dataDir: null, fingerprint: (s) => s };
  const repo = createRepository(disk, () => {});
  await repo.load();
  repo.save(second);
  await entered.promise;
  repo.save(latest);
  resume.resolve();
  await repo.drain();
  assert.deepEqual(copies, [latest]);
  assert.equal(files.get(main), latest);
  assert.equal(
    (await createRepository(disk, () => {}).load()).data.books[0].chapters[0]
      .body,
    "甲乙丙",
  );
});
