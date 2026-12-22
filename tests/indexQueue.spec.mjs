import { claimGroup } from "../src/core/indexRounds.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { initial, chapter } from "../src/core/library.ts";
import { studyHash as hash } from "../src/exchange/breakdown.ts";
import {
  pendingPositions,
  queueIndex,
  advanceIndex,
  restoreIndex,
} from "../src/core/indexQueue.ts";
import {
  createIndexStore,
  QueueWriteError,
} from "../src/persistence/indexQueue.ts";
const model = "fixture-local";
function fixture() {
  const b = initial().books[0];
  b.chapters = [1, 2, 3].map((n) => ({
    ...chapter(n),
    title: "章题" + n,
    body: "未公开的原稿" + n,
  }));
  const q = queueIndex(b, model, [1, 2, 3], hash);
  const restore = () => restoreIndex(JSON.stringify(q), b, model, hash);
  return { b, q, restore };
}
test("保存章节卡与推进队列之间退出时不重算，已完成摘要变动时阻止续建", () => {
  const { b, q, restore } = fixture();
  const c = b.chapters[0];
  c.agentPace = {
    key: hash(JSON.stringify({ 章题: c.title, 正文: c.body })),
    oneLine: "已靠岸",
  };
  q.attempts = 1;
  const recovered = restore();
  advanceIndex(q, b, hash);
  assert.deepEqual(recovered, q);
  assert.doesNotMatch(JSON.stringify(q), /未公开|章题|已靠岸|fixture-local/);
  c.agentPace.oneLine = "改写";
  assert.throws(restore);
});
test("拒绝错序、越界、模型不符及正文变化，忽略多余字段", () => {
  const { b, q, restore } = fixture();
  for (const list of [[], [3, 1], [0], [1, 1], [4], [1.5]])
    assert.throws(() => queueIndex(b, model, list, hash));
  assert.throws(() => restoreIndex(JSON.stringify(q), b, "another", hash));
  q.extra = "private";
  assert.ok(!("extra" in restore()));
  q.attempts = 3;
  assert.throws(restore);
  q.attempts = 2;
  assert.equal(restore().cursor, 0);
  assert.equal(restore().attempts, 1);
  q.history = "x";
  assert.throws(restore);
  q.history = "e";
  assert.throws(restore);
  q.history = "";
  b.chapters[2].title += "改";
  assert.throws(restore);
});
test("主动停止排在延迟写入之后，关闭等待撤销完成", async () => {
  let raw = null;
  const store = createIndexStore({
    getItem: async () => raw,
    setItem: async (k, v) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      raw = v;
    },
    removeItem: async () => {
      raw = null;
    },
  });
  const writes = [store.write(1, fixture().q), store.write(1, null)];
  await store.drain();
  assert.equal(raw, null);
  await Promise.all(writes);
});
test("写入抛错或回读不符都不能放行，失败后仍可清理", async () => {
  let fail = true;
  const store = createIndexStore({
    getItem: async () => null,
    setItem: async () => {
      if (fail) throw Error("disk");
    },
    removeItem: async () => {},
  });
  const { q } = fixture();
  await assert.rejects(store.write(1, q), QueueWriteError);
  fail = false;
  await assert.rejects(store.write(1, q), QueueWriteError);
  await store.write(1, null);
  await store.drain();
});
test("旧队列不扩大原来确认的发送次数，变更版本号无法提升上限", () => {
  const { b } = fixture();
  const q = queueIndex(b, model, [1, 2], hash, 1);
  delete q.history;
  delete q.work;
  q.attempts = 2;
  assert.equal(restoreIndex(JSON.stringify(q), b, model, hash).cursor, 1);
  q.version = 2;
  q.history = "";
  assert.throws(() => restoreIndex(JSON.stringify(q), b, model, hash));
});
test("四章一批，失败章先于下一批新章，恢复时跳过已保存的后章", () => {
  const { b } = fixture();
  b.chapters.push(chapter(4), chapter(5), chapter(6));
  let q = queueIndex(b, model, [1, 2, 3, 4, 5, 6], hash);
  const order = [];
  for (const code of "fssfesess") {
    order.push(q.positions[q.cursor]);
    const c = b.chapters[q.positions[q.cursor] - 1];
    if (code === "s")
      c.agentPace = {
        key: hash(JSON.stringify({ 章题: c.title, 正文: c.body })),
        oneLine: c.title,
      };
    advanceIndex(q, b, hash, code);
    q.work = {};
    q = restoreIndex(JSON.stringify(q), b, model, hash);
    if (order.length === 4) assert.deepEqual(pendingPositions(q), [1, 4, 5, 6]);
  }
  assert.deepEqual(order, [1, 2, 3, 4, 1, 4, 5, 6, 1]);
  assert.deepEqual(pendingPositions(q), [5]);
});
test("只有整批服务故障或连续两批全格式失败时暂停，第三次失败后移除", () => {
  const { b } = fixture();
  const q = queueIndex(b, model, [1], hash);
  assert.equal(advanceIndex(q, b, hash, "f").pause, "");
  assert.match(advanceIndex(q, b, hash, "f").pause, /连续两批/);
  assert.equal(advanceIndex(q, b, hash, "e").exhausted, true);
  assert.deepEqual(pendingPositions(q), []);
});
test("512 组队列与分批认领对照，每章完成后都从磁盘状态重建", () => {
  let seed = 2103;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  for (let sample = 0; sample < 512; sample++) {
    const { b } = fixture();
    b.chapters = Array.from({ length: 1 + (random() % 12) }, (_, i) => ({
      ...chapter(i + 1),
      title: String(i),
      body: "正文" + i,
    }));
    const positions = b.chapters.map((_, i) => i + 1);
    let q = queueIndex(b, model, positions, hash);
    let pending = positions.slice(),
      formats = 0;
    const counts = new Map();
    while (pending.length) {
      const claim = pending.slice(0, 4);
      let success = 0,
        service = 0;
      for (const [i, n] of claim.entries()) {
        assert.equal(q.positions[q.cursor], n);
        const outcome = "ssffe"[random() % 5];
        if (outcome === "s") {
          success++;
          const c = b.chapters[n - 1];
          c.agentPace = {
            key: hash(JSON.stringify({ 章题: c.title, 正文: c.body })),
            oneLine: c.title,
          };
        } else {
          if (outcome === "e") service++;
          counts.set(n, (counts.get(n) ?? 0) + 1);
        }
        if (outcome === "s" || counts.get(n) === 3)
          pending = pending.filter((k) => k !== n);
        let pause = false;
        if (i === claim.length - 1) {
          formats = success || service ? 0 : formats + 1;
          pause = !success && (service > 0 || formats >= 2);
          if (pause) formats = 0;
        }
        const decision = advanceIndex(q, b, hash, outcome);
        assert.equal(!!decision.pause, pause);
        q = restoreIndex(JSON.stringify(q), b, model, hash);
        assert.deepEqual(pendingPositions(q), pending);
      }
    }
    assert.equal(q.cursor, positions.length);
  }
});
test("设备时间参与排队校验，无时间的旧版队列仍可恢复", () => {
  const { b, q, restore } = fixture();
  assert.deepEqual(restore(), q);
  const dated = queueIndex(b, model, [1, 2, 3], hash, 2, 123456);
  assert.deepEqual(restoreIndex(JSON.stringify(dated), b, model, hash), dated);
  for (const stamp of [
    null,
    123457,
    -1,
    0.5,
    "123456",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() =>
      restoreIndex(
        JSON.stringify({ ...dated, enqueuedAt: stamp }),
        b,
        model,
        hash,
      ),
    );
  }
});

test("跨书分批等待较早确认的队列，旧队列不混入新版批次", () => {
  const { b, q } = fixture();
  const ready = { queue: q },
    loading = {},
    legacy = { queue: queueIndex(b, model, [1], hash, 1) };
  assert.equal(claimGroup([loading, ready]), undefined);
  assert.equal(claimGroup([ready, loading]), undefined);
  assert.deepEqual(claimGroup([ready, legacy]).slots, [ready, ready, ready]);
  assert.deepEqual(claimGroup([legacy, ready]).slots, [legacy]);
});

test("缩短批次的边界随结果校验，恢复后失败章排在未领章前", () => {
  const { b, q, restore } = fixture();
  advanceIndex(q, b, hash, "e", true);
  assert.equal(q.history, "E");
  assert.equal(restore().work.jobs[0].count, 1);
  assert.equal(restore().cursor, 0);
  q.history = "e";
  assert.throws(restore);
});

test("512 组多书索引与全局待办表对照，每批后由各书独立恢复", () => {
  let seed = 271;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  for (let sample = 0; sample < 512; sample++) {
    const owners = Array.from({ length: 2 + (random() % 5) }, (_, i) => {
      const { b } = fixture();
      b.localBookId = i + 1;
      b.name = "第" + i + "本";
      const positions = Array.from(
        { length: 1 + (random() % 3) },
        (_, j) => j + 1,
      );
      return { b, queue: queueIndex(b, model, positions, hash, 2, i + 1) };
    });
    let all = owners.flatMap((row) =>
      row.queue.positions.map((n) => ({ row, n, failed: 0 })),
    );
    while (all.length) {
      const { slots } = claimGroup(owners);
      const expected = all.slice(0, 4);
      assert.equal(slots.length, expected.length);
      for (const [i, row] of slots.entries()) {
        const { b, queue: q } = row;
        const item = expected[i];
        const n = q.positions[q.cursor];
        assert.equal(row, item.row);
        assert.equal(n, item.n);
        assert.equal(q.work.jobs[0].count, item.failed);
        const r = "ssfe"[random() % 4];
        if (r === "s") {
          const c = b.chapters[n - 1];
          c.agentPace = {
            key: hash(JSON.stringify({ 章题: c.title, 正文: c.body })),
            oneLine: b.name + n,
          };
        }
        if (r === "s" || ++item.failed >= 3)
          all = all.filter((t) => t !== item);
        advanceIndex(
          q,
          b,
          hash,
          r,
          i === slots.length - 1 && q.work.jobs.length > 1,
        );
      }
      for (const owner of owners) {
        owner.queue = restoreIndex(
          JSON.stringify(owner.queue),
          owner.b,
          model,
          hash,
        );
        assert.deepEqual(
          pendingPositions(owner.queue),
          all.filter((t) => t.row === owner).map((t) => t.n),
        );
      }
    }
  }
});
test("混合批次最后一个位置写卡后退出，恢复时不跨过等待重试的前章", () => {
  const { b, q, restore } = fixture();
  advanceIndex(q, b, hash, "e");
  q.attempts = 1;
  q.claimEnd = true;
  const before = restore();
  assert.equal(before.cursor, 1);
  assert.equal(before.claimEnd, undefined);
  const c = b.chapters[1];
  c.agentPace = {
    key: hash(JSON.stringify({ 章题: c.title, 正文: c.body })),
    oneLine: "已保存第二章",
  };
  const after = restore();
  assert.equal(after.history, "eS");
  assert.equal(after.cursor, 0);
  assert.deepEqual(pendingPositions(after), [1, 3]);
});
