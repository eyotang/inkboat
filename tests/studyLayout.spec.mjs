import test from "node:test";
import assert from "node:assert/strict";
import { studyLayout, visibleChapters } from "../src/core/studyLayout.ts";

test("万章目录连续覆盖视口，含失败行、字体缩放和滚动分段边界", () => {
  const rows = Array.from({ length: 10000 }, (_, n) => ({
    number: n + 1,
    error: n % 7 === 0 ? "模型未返回完整结果" : "",
  }));
  for (const [scale, viewport] of [
    [1, 136],
    [1.35, 547],
    [2, 808],
  ]) {
    const layout = studyLayout(rows, scale);
    let first = 0,
      last = 0;
    for (let y = 0; y <= layout.height; y += 10) {
      while (first < rows.length - 1 && layout.items[first].bottom <= y)
        first++;
      while (
        last < rows.length - 1 &&
        layout.items[last + 1].top < y + viewport
      )
        last++;
      const group = visibleChapters(
        layout,
        Math.floor(y / 160) * 160,
        viewport,
      );
      assert.ok(group[0].row.number <= first + 1);
      assert.ok(group.at(-1).row.number >= last + 1);
      assert.ok(group.length < 60);
    }
    assert.equal(first, 9999);
    assert.equal(
      visibleChapters(layout, layout.height * 2, viewport).at(-1).row,
      rows.at(-1),
    );
    for (const [i, entry] of layout.items.entries()) {
      assert.equal(entry.top, layout.items[i - 1]?.bottom ?? 0);
      assert.equal(entry.row, rows[i]);
      assert.ok(entry.bottom - entry.top >= (entry.row.error ? 84 : 46));
    }
  }
  assert.deepEqual(visibleChapters(studyLayout([], 1), 500, 480), []);
});

import { chapterBlocks } from "../src/core/studyLayout.ts";
test("稳定目录块跨桶不增删内部行，末端与从末章重开一致", () => {
  for (const n of [30, 120, 10000]) {
    const layout = studyLayout(Array.from({ length: n }, (_, i) => ({
      number: i+1, error: n === 10000 && i % 7 === 0 ? "失败" : "",
    })), 1);
    let previous = new Map();
    let peak = 0;
    for (let offset=0; offset<layout.height; offset+=160) {
      const groups = chapterBlocks(layout, offset, 518);
      const numbers = groups.flatMap(g=>g.items.map(item=>item.row.number));
      const current = new Map();
      for (const g of groups) {
        const k = g.items[0].row.number;
        const value = g.items.map(item=>item.row.number).join(",");
        if (previous.has(k)) assert.equal(previous.get(k),value);
        current.set(k,value);
      }
      previous = current;
      peak = Math.max(peak,numbers.length);
      for(const item of visibleChapters(layout, offset, 518))
        assert.ok(numbers.includes(item.row.number));
      assert.ok(numbers.length<=60);
    }
    console.log(n, "peak", peak);
    if(n===120) {
      const rows = chapterBlocks(layout,4960,518).flatMap(g=>g.items);
      assert.deepEqual(rows.map(i=>i.row.number),Array.from({length:24},(_,i)=>97+i));
      assert.equal(rows.at(-1).top-5002+289,761);
    }
  }
});
