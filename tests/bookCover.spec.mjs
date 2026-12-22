import test from "node:test";
import assert from "node:assert/strict";
import { coverColors, coverTitle } from "../src/core/bookCover.ts";
import { themes } from "../src/core/skin.ts";
import { catalogue } from "../src/core/catalog.ts";
import { initial } from "../src/core/library.ts";
test("默认封面在 12、18 字时分别缩小，首页、卡片、列表采用各自字号", () => {
  for (const [place, size, width] of [
    ["shelf", [12, 10.5, 9.5], 84],
    ["list", [15, 13, 11.5], 124],
    ["grid", [17, 15, 13], 116],
  ]) {
    for (const [i, count] of [11, 12, 17, 18].entries())
      assert.equal(
        coverTitle("春".repeat(count), place, width).fontSize,
        size[[0, 1, 1, 2][i]],
      );
  }
});
test("书名从右向左逐列排版，短标题、9+7、11+9 和不拆分非 BMP 字符", () => {
  for (const [name, sizes, step] of [
    ["雾港来信", [4], 20],
    ["当最后一班渡船驶向无人的北方群岛", [9, 7], 16],
    ["星际邮差在时间尽头的旧书店里捡到一颗星星", [11, 9], 13],
    ["𠮷野春天", [4], 20],
  ]) {
    const t = coverTitle(name, "grid", 116);
    assert.equal(t.advance, step);
    assert.deepEqual(
      t.columns.reverse().map((x) => x.split("\n").length),
      sizes,
    );
    assert.equal(t.columns.join("").replaceAll("\n", ""), name);
  }
});
test("小封面与字体缩放保留可读首字，超长标题只在最左列截断", () => {
  for (const width of [52, 84, 116, 124]) {
    const t = coverTitle("墨" + "海".repeat(150), "grid", width, 1.5);
    assert.ok(t.columns.length * t.columnWidth <= width - 2 * t.right);
    assert.ok(t.columns.at(-1).startsWith("墨"));
    assert.ok(t.columns[0].endsWith("…"));
    assert.ok(
      t.columns.every(
        (x) =>
          x.split("\n").length * t.advance * 1.5 <= width * 1.5 - 2 * t.top,
      ),
    );
  }
});
test("换肤封面遮色按纸色与强调色混合，夜间亮度和透明度降低", () => {
  for (const theme of Object.values(themes)) {
    const day = coverColors(theme, false),
      night = coverColors(theme, true);
    assert.match(day.paper, /^#[0-9a-f]{6}$/);
    assert.match(night.tint, /^#[0-9a-f]{6}9e$/);
    assert.ok(night.opacity < day.opacity);
    assert.notEqual(day.filter, night.filter);
  }
});
test("标题、分类、简介与标签按原顺序跨字段搜索，排除私有设定、分组和消歧编号", () => {
  const data = initial();
  const b = data.books[0];
  b.name = "雾港";
  b.profile = {
    category: "悬疑",
    intro: "陌生来信",
    tags: ["北岛", "Mystery"],
  };
  b.notes = "旧船";
  b.groupOverride = "远洋";
  const count = (q) =>
    catalogue(
      data,
      q,
      null,
      "最近更新",
      (x) => x.name + " #7",
      () => 0,
    ).total;
  for (const q of ["雾港 悬疑", "疑 陌生", "信 北岛 mystery"])
    assert.equal(count(q), 1);
  for (const q of ["北岛 来信", "旧船", "远洋", "#7"]) assert.equal(count(q), 0);
});
