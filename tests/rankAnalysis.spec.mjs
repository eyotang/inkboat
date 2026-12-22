import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, rankDates } from "../src/core/rankAnalysis.ts";
const row = (id, category = "仙侠", rankChange = 0) => ({
  id,
  category,
  rankChange,
  title: "书" + id,
  author: "笔名",
  value: "1万",
});
const today = "2026-01-05";
const sources = [
  {
    code: "a",
    category: "仙侠",
    history: [
      { day: "2026-01-03", rows: [row("2"), row("1")] },
      { day: today, rows: [row("1"), row("2"), row("3", "仙侠", -9)] },
      { day: "2026-01-06", rows: [row("4", "未来")] },
    ],
  },
  {
    code: "b",
    category: "都市",
    history: [
      {
        day: today,
        rows: [row("2", "都市"), row("1", "都市"), row("5", "都市")],
      },
      { day: "2026-01-04", rows: [row("1", "都市")] },
    ],
  },
];
test("热度榜去重和分析去重互相独立，分类分布计入重复作品，标签按最优名次", () => {
  const a = analyzeSources(sources, today, today, "all");
  assert.deepEqual(
    a.distribution.map((x) => [x.name, x.count]),
    [
      ["仙侠", 3],
      ["都市", 3],
    ],
  );
  assert.deepEqual(a.tags(7).lines, [
    { name: "仙侠", values: [0, 0, 0, 0, 2, 0, 2], total: 4 },
    { name: "都市", values: [0, 0, 0, 0, 0, 1, 2], total: 3 },
  ]);
  assert.equal(a.prior, "2026-01-03");
  assert.deepEqual(
    a.change.map((x) => [x.id, x.change]),
    [
      ["3", -9],
      ["1", 1],
      ["2", -1],
    ],
  );
});
test("标签从今天倒推，指定统计日限定分类和竞品，竞品缺失为 null", () => {
  const a = analyzeSources(sources, today, "2026-01-04", "b");
  assert.deepEqual(a.tags(7).dates, [
    "2025-12-30",
    "2025-12-31",
    "2026-01-01",
    "2026-01-02",
    "2026-01-03",
    "2026-01-04",
    today,
  ]);
  assert.deepEqual(
    a.distribution.map((x) => [x.name, x.count]),
    [["都市", 1]],
  );
  assert.deepEqual(
    a.compare(3, [row("1"), row("2")]).lines.map((x) => x.values),
    [
      [null, 2, 1],
      [null, 1, null],
    ],
  );
  assert.equal(a.category, "都市");
  assert.equal(a.change[0].change, 0);
});
test("前六标签按首次出现打破平局，分类取一级，二级标签优先", () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...row(String(i), "子类" + i),
    primary: "主类" + i,
  }));
  const a = analyzeSources(
    [{ code: "a", history: [{ day: today, rows }] }],
    today,
    today,
    "a",
  );
  assert.equal(a.distribution.length, 10);
  assert.equal(a.distribution[0].name, "主类0");
  assert.deepEqual(
    a.tags(15).lines.map((x) => x.name),
    rows.slice(0, 6).map((x) => x.category),
  );
  assert.deepEqual(rankDates("2024-03-01", 3), [
    "2024-02-28",
    "2024-02-29",
    "2024-03-01",
  ]);
  assert.equal(a.tags(30).dates.length, 30);
});
test("同名不同 ID 分开计算，相同名次先出现的源获选，无数据时不生成虚假系列", () => {
  const b = analyzeSources(
    ["甲", "乙"].map((category, j) => ({
      code: category,
      history: [
        {
          day: today,
          rows: [
            row("x", category),
            { ...row(String(j), category), title: "同名" },
          ],
        },
      ],
    })),
    today,
    today,
    "all",
  );
  assert.deepEqual(
    b.tags(7).lines.map((x) => x.total),
    [2, 1],
  );
  assert.deepEqual(
    b.compare(2, [row("0"), row("1")]).lines.map((x) => x.values),
    [
      [null, 2],
      [null, 2],
    ],
  );
  assert.deepEqual(analyzeSources([], today, today, "").tags(7).lines, []);
});
test("来源跳号保留原名次，跨来源去重取更高名次，汇总重新编号", async () => {
  const { mergeFanqie } = await import("../src/core/fanqieAggregate.ts");
  const { positions } = await import("../src/core/charts.ts");
  const { validateRows } = await import("../src/core/rankHistory.ts");
  const a = { ...row("1"), sourceRank: 9 },
    b = { ...row("1", "都市"), sourceRank: 5 };
  const view = analyzeSources(
    [
      {
        code: "a",
        history: [
          { day: today, rows: [a] },
          { day: "2026-01-04", rows: [{ ...a, sourceRank: 11 }] },
        ],
      },
      { code: "b", history: [{ day: today, rows: [b] }] },
    ],
    today,
    today,
    "a",
  );
  assert.equal(view.change[0].change, 2);
  assert.equal(view.tags(7).lines[1].name, "都市");
  assert.deepEqual(view.compare(2, [a]).lines[0].values, [11, 5]);
  assert.equal(positions(mergeFanqie([[a], [b]]), [])[0].rank, 1);
  assert.throws(() => validateRows([{ ...a, sourceRank: 0 }]));
});
