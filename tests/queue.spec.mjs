import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode, chapter } from "../src/core/library.ts";
import { attach, result, enqueue, unchanged } from "../src/core/queue.ts";
test("逐章断点随章移动，富文本和已有稿跳过，孤立或重复断点拒绝读取", () => {
  const data = initial(),
    owner = data.books[0],
    c = owner.chapters[0];
  const rich = { ...chapter(2), rich: { type: "doc", content: [] } };
  owner.chapters.push(rich, { ...chapter(3), body: "原稿" }, chapter(4));
  enqueue(owner);
  assert.deepEqual(
    owner.chapters.map((x) => !!x.step),
    [true, false, false, true],
  );
  attach(owner, c, {
    model: "fixture",
    task: "正文",
    time: 1,
    output: "结果一",
    applied: false,
  });
  owner.chapters.reverse();
  const reopened = decode(JSON.stringify(data)).books[0];
  assert.equal(result(reopened, reopened.chapters[3]).output, "结果一");
  c.title = "更名";
  assert.equal(unchanged(c), false);
  owner.chapters[0].step.key = c.step.key;
  assert.throws(() => decode(JSON.stringify(data)), /断点/);
  owner.chapters[0].step.key = "missing";
  assert.throws(() => decode(JSON.stringify(data)), /断点/);
});
