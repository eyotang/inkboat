import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources } from "../src/core/rankAnalysis.ts";
import { rankReportMessages } from "../src/core/rankReport.ts";
import { positions } from "../src/core/charts.ts";
import { runLocal } from "../src/services/workflow.ts";
import { EmptyReply } from "../src/core/writing.ts";
const day = "2026-01-05";
const rows = Array.from({ length: 33 }, (_, i) => ({
  id: String(i),
  title: "测试书" + i,
  author: "作者" + i,
  category: "二级" + i,
  primary: "一级" + i,
  value: "",
  intro: "私密",
  chapter: "禁止附加",
  updated: "昨天",
}));
const history = [{ day, rows }];
const view = analyzeSources(
  [{ history, code: "a", category: "书榜", invalid: false }],
  day,
  day,
  "a",
);
const input = {
  context: "起点中文网 · 畅销榜 · 男频 · 全部 · 2026-01-05",
  metric: "",
  rows: positions(rows, []),
  aggregate: false,
};
test("报告按 20、10、8 截取，占比分母覆盖未列出的分类，限定公开字段", () => {
  const { system, user } = rankReportMessages(undefined, input, view);
  assert.match(system, /300 字以内/);
  const [context, rank, moves, categories] = user.split("\n\n");
  assert.equal(context, "【榜单】" + input.context);
  assert.equal(rank.split("\n").length, 21);
  assert.equal(moves.split("\n").length, 11);
  assert.equal(categories.split("\n").length, 9);
  assert.match(categories, /一级7 3%（1 本）$/);
  assert.match(rank, /20. 测试书19 \/ 作者19 \/ 一级19$/);
  assert.doesNotMatch(user, /二级|私密|昨天|禁止附加|测试书20/);
});
test("汇总榜不使用表格的跨日序号差，保留来源变动区块，未取到的分析区块不补造", () => {
  const page = {
    ...input,
    aggregate: true,
    rows: positions([rows[1]], [rows[0], rows[1]]),
  };
  const empty = analyzeSources([], day, day, "a");
  assert.doesNotMatch(
    rankReportMessages(undefined, page, empty).user,
    /名次|分类占比/,
  );
  assert.match(rankReportMessages(undefined, page, view).user, /【名次变化】/);
  assert.match(
    rankReportMessages(undefined, { ...page, aggregate: false }, empty).user,
    /名次↑1/,
  );
});
test("空内容与服务异常分开处理", async () => {
  await assert.rejects(
    runLocal("fixture", "榜单", "榜单解读", async () => ({
      ok: true,
      json: async () => ({ response: " ", done: true }),
    })),
    EmptyReply,
  );
});
