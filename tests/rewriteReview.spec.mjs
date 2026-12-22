import test from "node:test";
import assert from "node:assert/strict";
import { chapter, write } from "../src/core/library.ts";
import { validateTextStats } from "../src/core/net.ts";
import {
  beginReview,
  trackReview,
  rewriteCredit,
  applyCredit,
} from "../src/core/rewriteReview.ts";
const plain = (body) => ({ ...chapter(1), body });
const run = (text, mark) =>
  mark
    ? { type: "text", text, marks: [{ type: mark }] }
    : { type: "text", text };
test("精确修改重复文字的第二处，保留两侧不同样式和跨段快照", () => {
  const c = plain("旧旧\n书页");
  c.rich = {
    type: "doc",
    content: [
      { type: "paragraph", content: [run("旧", "italic"), run("旧", "bold")] },
      {
        type: "paragraph",
        content: [run("书", "underline"), run("页", "strike")],
      },
    ],
  };
  c.formatted = { doc: c.rich, body: c.body };
  const r = beginReview(c, 1, 4, "新章\n续");
  assert.equal(r.original, "旧\n书");
  assert.equal(r.body, "旧新章\n续页");
  assert.deepEqual(r.rich.content[0].content, [
    run("旧", "italic"),
    run("新章", "bold"),
  ]);
  assert.deepEqual(r.rich.content[1].content[1], run("页", "strike"));
  assert.equal(r.before.rich, c.rich);
  assert.equal(r.before.rich.content[1].content[0].text, "书");
  const edited = { ...c, body: r.body, rich: r.rich, formatted: r.formatted };
  write(edited, "题\n" + r.body);
  const moved = trackReview(r, edited);
  assert.equal(moved.before.body, "题\n旧旧\n书页");
  assert.deepEqual(moved.before.rich.content.slice(1), c.rich.content);
});
test("改写前后另有增删，逐次映射而不按文案搜索", () => {
  let r = beginReview(plain("新文\n旧信\n新文"), 3, 5, "新文");
  for (const [body, start, rollback] of [
    ["🌧新文\n新文\n新文", 5, "🌧新文\n旧信\n新文"],
    ["🌧新文\n新文！\n新文", 5, "🌧新文\n旧信！\n新文"],
    ["🌧\n新文！\n新文", 3, "🌧\n旧信！\n新文"],
    ["🌧\n新文！", 3, "🌧\n旧信！"],
    ["🌧\n注：新文！", 5, "🌧\n注：旧信！"],
  ]) {
    r = trackReview(r, plain(body));
    assert.equal(r.start, start);
    assert.equal(r.before.body, rollback);
  }
});
test("重复字造成范围不唯一、样式变化或改在新文内时失效", () => {
  const r = beginReview(plain("旧字"), 0, 2, "信");
  assert.equal(trackReview(r, plain("信信")), null);
  assert.equal(trackReview(r, plain("删掉")), null);
  assert.equal(trackReview(r, { ...r, rich: { type: "doc" } }), null);
  const s = beginReview(plain("书\n片段\n后记"), 2, 4, "江上夜色");
  for (const body of [
    "书\n江上秋色\n后记",
    "旧\n江上夜色\n新",
    "书后记",
    "书\n江夜色\n后记",
  ])
    assert.equal(trackReview(s, plain(body)), null);
});
test("拒绝空输出、原样输出、越界选择和不能回写的富文本", () => {
  for (const [start, end, answer] of [
    [-1, 1, "新"],
    [1, 1, "新"],
    [0, 2, "新"],
    [0, 1, "  "],
    [0, 1, "甲"],
  ])
    assert.equal(beginReview(plain("甲"), start, end, answer), null);
  const unsupported = {
    ...plain("甲"),
    rich: { type: "doc", content: [{ type: "image" }] },
  };
  assert.equal(beginReview(unsupported, 0, 1, "乙"), null);
});
test("跨日废弃按生成日撤回双口径净增，手写和已有 AI 字数保持不变", () => {
  const c = chapter(1),
    now = new Date(2026, 11, 21, 23, 59);
  write(c, "甲。", now, true);
  write(c, "甲。乙", now, false, "key");
  const credit = rewriteCredit("甲。", "天色暗了！……", now);
  assert.deepEqual(credit, { day: "2026-12-21", all: 5, text: 3 });
  applyCredit(c, credit, true);
  write(c, "甲。乙丙", now, false, "paste");
  write(c, "甲。乙丙丁", new Date(2026, 11, 22, 0, 1), true);
  applyCredit(c, credit, false);
  assert.deepEqual(c.days, { "2026-12-21": 4, "2026-12-22": 1 });
  assert.deepEqual(c.aiDays, { "2026-12-21": 2, "2026-12-22": 1 });
  assert.deepEqual(c.textStats.aiDays, { "2026-12-21": 1, "2026-12-22": 1 });
  assert.equal(c.keyDays[credit.day], 1);
  assert.equal(c.pasteDays[credit.day], 1);
  validateTextStats(c);
});
test("标点净增与文字净增取各自非负值，旧库统计不中断", () => {
  const c = chapter(1);
  const first = rewriteCredit("江河", "水！！！", new Date(2026, 0, 8));
  c.days[first.day] = 10;
  applyCredit(c, first, true);
  assert.equal(c.textStats.incomplete[first.day], true);
  assert.equal(c.aiDays[first.day], 2);
  assert.equal(c.textStats.aiDays[first.day], 0);
  const second = rewriteCredit("水！！！", "江河", new Date(2026, 0, 8));
  applyCredit(c, second, true);
  applyCredit(c, first, false);
  assert.equal(c.days[first.day], 10);
  assert.equal(c.textStats.aiDays[first.day], 1);
  validateTextStats(c);
});
