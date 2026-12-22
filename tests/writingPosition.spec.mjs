import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { initial, chapter, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import {
  positionKey,
  findPositionIndex,
  positionTable,
  savePosition,
  restorePosition,
  positionRetention,
  positionLimit,
} from "../src/core/writingPosition.ts";
const hash = (raw) => createHash("sha256").update(raw).digest("hex");
const now = Date.UTC(2026, 11, 21);
const key = (b, c) => positionKey(b, c, hash);
test("本机位置按书与章区分，已有编号和创建时间优先，重排及重名导入互不串用", () => {
  const lib = initial(),
    b = lib.books[0],
    c = b.chapters[0];
  c.body = "私有正文";
  c.title = "私有章名";
  c.created = 102;
  const one = key(b, c);
  assert.match(one, /^1:[a-f\d]{64}$/);
  const old = { ...chapter(2), legacy: { chapter: { id: 237 } } };
  b.chapters.unshift(old);
  c.title = "改名";
  assert.equal(key(b, c), one);
  const two = key(b, old);
  old.title = "新卷";
  old.volume = "卷乙";
  assert.equal(key(b, old), two);
  assert.notEqual(two, one);
  b.chapters.push(chapter(1), chapter(1));
  assert.notEqual(key(b, b.chapters[2]), key(b, b.chapters[3]));
  assert.equal(key(b, chapter(1)), undefined);
  const next = decode(JSON.stringify(lib));
  appendLibrary(next, decode(JSON.stringify(lib)));
  assert.notEqual(key(next.books[1], next.books[1].chapters[1]), one);
  assert.equal(JSON.stringify(lib).includes(one), false);
});
test("保留 30 天内的位置，过滤坏数据与未知字段，限制本机表大小", () => {
  const row = savePosition("秘密文稿", 2, 123.5, now),
    k = "1:" + hash("q");
  assert.deepEqual(row, {
    docSize: 4,
    contentSize: 6,
    pos: 2,
    scrollTop: 124,
    updatedAt: new Date(now).toISOString(),
  });
  const parse = (obj) => positionTable(JSON.stringify(obj), now);
  for (const bad of ["{", "null", "[]", "false"])
    assert.deepEqual(positionTable(bad, now), {});
  for (const invalid of [
    { pos: 5 },
    { pos: -2 },
    { scrollTop: -1 },
    { updatedAt: "坏时间" },
    { docSize: 2.1 },
    { updatedAt: new Date(now - positionRetention - 1).toISOString() },
  ])
    assert.deepEqual(parse({ [k]: { ...row, ...invalid } }), {});
  assert.deepEqual(parse({ [k]: { ...row, body: "泄露" }, oops: row }), {
    [k]: row,
  });
  const many = {};
  for (let i = 0; i < positionLimit + 10; i++)
    many["1:" + hash(String(i))] = savePosition("他", 1, i, now - i);
  const trimmed = parse(many);
  assert.equal(Object.keys(trimmed).length, positionLimit);
  assert.equal(trimmed["1:" + hash("0")].pos, 1);
  assert.equal(trimmed["1:" + hash(String(positionLimit))], undefined);
});
test("正文漂移超过 200 或两成的较大者退至章末，旧偏移夹在边界，表情保持完整", () => {
  const old = savePosition("灯".repeat(1100), 900, 83, now);
  assert.deepEqual(restorePosition(old, "潮".repeat(880)), {
    pos: 880,
    scrollTop: 83,
    drifted: false,
  });
  assert.deepEqual(restorePosition(old, "潮".repeat(879)), {
    pos: 879,
    scrollTop: 0,
    drifted: true,
  });
  const small = savePosition("月色", 1, 23, now);
  assert.equal(restorePosition(small, "舟".repeat(202)).drifted, false);
  assert.equal(restorePosition(small, "舟".repeat(203)).drifted, true);
  assert.equal(restorePosition(small, "🌙").pos, 0);
  const long = "雾".repeat(1000000);
  assert.equal(restorePosition(small, long).pos, long.length);
});

test("听书记录移位后逐章键一致，含重名、同刻创建和混排旧章节", () => {
  const b = initial().books[0];
  const old = { ...chapter(2), legacy: { chapter: { id: 128 } }, created: 6 };
  b.chapters.push(
    old,
    { ...chapter(3), created: 6 },
    { ...chapter(4), created: 6 },
    chapter(1),
    chapter(1),
  );
  for (const [i, c] of b.chapters.entries()) {
    assert.equal(findPositionIndex(b, key(b, c), 50, hash), i);
    assert.equal(findPositionIndex(b, key(b, c), i, hash), i);
  }
  const removed = key(b, old);
  b.chapters.splice(1, 1);
  assert.equal(findPositionIndex(b, removed, 1, hash), -1);
});

test("旧本机记录继续按 UTF-16 比较，新增记录区分硬换行和分段", () => {
  const body = "江\n".repeat(299) + "江江";
  const original = savePosition("江".repeat(600), 4, 100, now);
  const legacy = { ...original };
  delete legacy.contentSize;
  const k = "1:" + hash("old");
  const read = (r) => positionTable(JSON.stringify({ [k]: r }), now)[k];
  assert.deepEqual(read(legacy), legacy);
  assert.deepEqual(restorePosition(read(legacy), body), {
    pos: 4,
    scrollTop: 100,
    drifted: false,
  });
  assert.deepEqual(restorePosition(read(original), body), {
    pos: 600,
    scrollTop: 0,
    drifted: true,
  });
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          ...Array.from({ length: 299 }, () => [
            { type: "text", text: "江" },
            { type: "hardBreak" },
          ]).flat(),
          { type: "text", text: "江江" },
        ],
      },
    ],
  };
  assert.deepEqual(restorePosition(read(original), body, doc), {
    pos: 4,
    scrollTop: 100,
    drifted: false,
  });
  for (const bad of ["0", -2, 3.4, null])
    assert.equal(read({ ...original, contentSize: bad }), undefined);
});
