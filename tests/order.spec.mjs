import assert from "node:assert/strict";
import test from "node:test";
import { book, chapter } from "../src/core/library.ts";
import { reorder } from "../src/core/order.ts";
test("跨卷和越界拒绝，卷章顺序变化后保留原章节对象和 ID", () => {
  const b = book(1);
  b.volumeNames = ["甲", "乙", "空"];
  b.chapters = [1, 2, 3, 4].map((i) => ({
    ...chapter(i),
    volume: i < 4 ? "甲" : "乙",
    legacy: { chapter: { id: i } },
  }));
  const original = b.chapters[0],
    before = JSON.stringify(b);
  assert.equal(reorder(b, "chapter", 0, 3), false);
  assert.equal(reorder(b, "volume", -1, 0), false);
  assert.equal(JSON.stringify(b), before);
  assert.ok(reorder(b, "chapter", 0, 2));
  assert.ok(reorder(b, "volume", 0, 2));
  assert.deepEqual(b.volumeNames, ["乙", "空", "甲"]);
  assert.equal(b.chapters[b.index], original);
  assert.deepEqual(
    b.chapters.map((c) => c.legacy.chapter.id),
    [4, 2, 3, 1],
  );
});
