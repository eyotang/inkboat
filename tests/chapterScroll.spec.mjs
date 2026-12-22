import { test } from "node:test";
import assert from "node:assert/strict";
import { chapterScroll } from "../src/core/chapterScroll.ts";
test("章尾四点容差、短章八点阈值和回顶入口", () => {
  for (const [offset, height, client, away, bottom] of [
    [8, 808, 800, false, false],
    [4, 809, 800, false, false],
    [5, 809, 800, false, true],
    [120, 1037, 747, false, false],
    [121, 1037, 747, true, false],
    [285, 1037, 747, true, false],
    [286, 1037, 747, true, true],
    [50, 800, 200, false, false],
    [51, 800, 200, true, false],
    [9000, 1037, 747, true, true],
    [-30, 1037, 747, false, false],
    [0, 0, 0, false, false],
  ]) {
    const state = chapterScroll(offset, height, client);
    assert.deepEqual([state.away, state.bottom], [away, bottom]);
  }
});
test("滚动条按可见比例计算，超长章节拖动范围包含首尾", () => {
  const mid = chapterScroll(154, 1037, 747);
  assert.equal(mid.limit, 290);
  assert.equal(mid.thumb, 538);
  assert.equal(mid.start, 111);
  for (const [content, view] of [
    [300, 747],
    [1037, 747],
    [8e6, 520],
    [900, 30],
    [0, 0],
  ]) {
    const start = chapterScroll(-10, content, view);
    const end = chapterScroll(9e6, content, view);
    assert.equal(start.start, 0);
    assert.equal(end.start + end.thumb, view);
    assert.ok(end.thumb >= Math.min(view, 40));
    let previous = 0;
    for (let i = 0; i <= 100; i++) {
      const { start, travel } = chapterScroll(
        (content * i) / 100,
        content,
        view,
      );
      assert.ok(start >= previous && start <= travel);
      previous = start;
    }
  }
});
