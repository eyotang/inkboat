import test from "node:test";
import assert from "node:assert/strict";
import { rankFeedback, feedbackPreview } from "../src/core/feedback.ts";
import { fanqieSources } from "../src/core/fanqie.ts";
import { qidianSources } from "../src/core/qidian.ts";

const empty = {
  chart: 1,
  female: false,
  category: "",
  query: " ",
  day: "",
  compareDay: "",
};
test("番茄所有榜单反馈带分类编码，切换男女频时以源为准", () => {
  for (const fan of fanqieSources) {
    const info = Object.fromEntries(rankFeedback({ ...empty, fan }));
    assert.equal(info.分类编码, fan.code);
    assert.equal(info.categoryName, fan.category);
    assert.equal(info.榜单类型, fan.kind === 2 ? "reading" : "new");
    assert.equal(info.男女频, fan.girl ? "female" : "male");
    assert.ok(!("搜索词" in info || "bookTitle" in info || "日期" in info));
  }
});
test("起点、七猫反馈使用原版榜单类型并带入筛选和比较日期", () => {
  for (const qi of qidianSources) {
    const info = Object.fromEntries(rankFeedback({ ...empty, qi }));
    assert.equal(
      info.榜单类型,
      { hotsales: "hotsale", yuepiao: "monthTicket", newauthor: "newauthor" }[
        qi.kind
      ],
    );
    assert.equal(info.男女频, qi.girl ? "female" : "male");
    assert.equal(info.平台, "qidian");
  }
  for (const chart of [1, 2, 4]) {
    const info = Object.fromEntries(
      rankFeedback({
        ...empty,
        chart,
        category: "仙侠",
        day: "2026-12-20",
        compareDay: "2026-12-18",
      }),
    );
    assert.equal(info.榜单类型, { 1: "hot", 2: "new", 4: "collect" }[chart]);
    assert.equal(info.categoryName, "仙侠");
    assert.equal(info.日期, "2026-12-20");
    assert.equal(info.compareDate, "2026-12-18");
    assert.equal(info.平台, "qimao");
  }
});
test("反馈预览去掉首尾空白并保留段内空行", () => {
  assert.equal(
    feedbackPreview("  标题 ", "\n  说明\n\n第二段  ", [["平台", "qidian"]]),
    "问题标题：标题\n问题描述：\n说明\n\n第二段\n\n上下文信息：\n- 平台：qidian",
  );
});
