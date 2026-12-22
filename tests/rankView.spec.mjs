import { test } from "node:test";
import assert from "node:assert/strict";
import {
  positions,
  distribution,
  rankTrends,
  rankBrief,
} from "../src/core/charts.ts";
import { validateRows } from "../src/core/rankHistory.ts";
import { qimao } from "../src/services/online.ts";
const first = {
  id: "1",
  title: "海",
  author: "一",
  value: "0.3亿",
  primary: "幻想",
  category: "仙侠",
};
const second = {
  id: "2",
  title: "山",
  author: "二",
  value: "12万",
  primary: "幻想",
  category: "玄幻",
};
const third = {
  id: "3",
  title: "河",
  author: "三",
  value: "0",
  category: "历史",
};
test("七猫根据同书编号计算名次和万亿单位热度差，未知热度不当作零", () => {
  const current = positions(
    [first, second, third],
    [
      { ...second, value: "" },
      { ...first, value: "2880万" },
    ],
  );
  assert.equal(current[0].change, 1);
  assert.equal(current[0].heatChange, 1200000);
  assert.equal(current[1].change, -1);
  assert.equal(current[1].heatChange, null);
  assert.equal(current[2].incoming, true);
  assert.deepEqual(distribution(current), [
    { name: "幻想", count: 2, percent: 66.7 },
    { name: "历史", count: 1, percent: 33.3 },
  ]);
});
test("按日统计二级分类和竞品轨迹，缺日不假定排名，缺书标空", () => {
  const result = rankTrends(
    [
      { day: "2026-07-05", rows: [first, third] },
      { day: "2026-07-01", rows: [second, first] },
      { day: "2026-06-28", rows: [second, first, third] },
      { day: "2026-07-06", rows: [second, third] },
    ],
    "2026-07-05",
    7,
    ["1", "3"],
  );
  assert.deepEqual(result.dates, ["2026-07-01", "2026-07-05"]);
  assert.deepEqual(
    result.books.map((item) => item.values),
    [
      [2, 1],
      [null, 2],
    ],
  );
  assert.deepEqual(result.tags[0], { name: "仙侠", values: [1, 1], total: 2 });
});
test("详情字段仅用于本地显示，模型输入不携带作者、简介、章节和外链", async () => {
  let requests = 0;
  const rows = await qimao(true, 1, 1, async (url) => {
    requests++;
    assert.match(url, /^https:\/\/www\.qimao\.com\/qimaoapi/);
    return Response.json({
      data: {
        table_data: [
          {
            book_id: "1",
            title: "书",
            author: "作家",
            number: 12,
            unit: "万",
            category1_name: "想象",
            category2_name: "奇幻",
            intro: "书籍简介",
            is_over: 1,
            latest_chapter_title: "新章节",
            update_time: "昨天",
            image_link: "https://example.invalid/img",
          },
        ],
      },
    });
  });
  assert.equal(requests, 1);
  validateRows(rows);
  assert.equal(rows[0].status, "已完结");
  assert.equal(rows[0].chapter, "新章节");
  assert.equal(rows[0].intro, "书籍简介");
  assert.equal(rows[0].updated, "昨天");
  assert.doesNotMatch(JSON.stringify(rows), /example.invalid/);
  assert.doesNotMatch(rankBrief("新书榜", rows), /作家|书籍简介|新章节|昨天/);
  for (const key of ["primary", "status", "chapter", "intro", "updated"])
    assert.throws(() => validateRows([{ ...rows[0], [key]: {} }]), /榜单行/);
});
