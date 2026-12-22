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
