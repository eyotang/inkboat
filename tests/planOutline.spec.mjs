import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOutline } from "../src/core/writing.ts";
import { readOutline, chapterDetails } from "../src/core/planOutline.ts";
import { brief, enqueue } from "../src/core/queue.ts";
import { initial, decode } from "../src/core/library.ts";
import { newPlan } from "../src/core/plans.ts";

test("旧版平铺和嵌套大纲均按所属卷归档，保留阶段和占位章", () => {
  const raw = {
    titleOptions: [
      { id: "a", name: "旧名" },
      { id: "b", name: "归途" },
    ],
    selectedTitleId: "b",
    volumes: [
      {
        id: "v1",
        title: "归航",
        summary: "启程",
        stages: [{ id: "s1", goal: "取信" }],
      },
      { id: "v2", title: "抵达" },
    ],
    chapters: [
      { volumeId: "v2", title: "灯火", expanded: true },
      { volumeId: "v1", title: "浅滩", stageId: "s1", summary: "大雾弥漫" },
    ],
  };
  const doc = readOutline(JSON.stringify(raw));
  assert.equal(doc.title, "归途");
  assert.equal(doc.volumes[0].chapters[0].stageId, "s1");
  assert.equal(doc.volumes[1].chapters[0].expanded, true);
  doc.volumes[0].title = "改名";
  const nested = parseOutline(JSON.stringify(doc));
  assert.deepEqual(nested.titles, ["浅滩", "灯火"]);
  assert.deepEqual(
    parseOutline(JSON.stringify({ ...doc, chapters: raw.chapters })).titles,
    nested.titles,
  );
  assert.equal(nested.volumes[0].title, "改名");
  assert.equal(nested.volumes[0].stages[0].goal, "取信");
  raw.chapters[1].volumeId = "other";
  assert.throws(() => parseOutline(JSON.stringify(raw)), /所属分卷/);
});
test("旧章题、Markdown、卷题识别和目录歧义保护", () => {
  assert.deepEqual(parseOutline("旧书\n开端\n结局").titles, ["开端", "结局"]);
  const outline = parseOutline(
    "书名：观潮\r\n## 第一卷 风起｜概要\r\n章一｜寻找老师\r\n【第二卷】故人\n章二",
  );
  assert.deepEqual(outline.titles, ["章一", "章二"]);
  assert.equal(outline.volumes[0].summary, "概要");
  assert.equal(outline.volumes[1].title, "第二卷 故人");
  assert.throws(
    () => parseOutline("书\n第一卷\n章一\n第一卷\n章二"),
    /卷名重复/,
  );
  assert.throws(() => parseOutline("书\n第一卷\n第一章\n第二卷"), /添加章节/);
  assert.throws(() => parseOutline("书\n第一卷"), /章题/);
});
test("细纲只按唯一章题或完整等长列表匹配，手动连写不自动带入设定", () => {
  assert.deepEqual(
    [...chapterDetails(["甲", "乙"], "乙｜来信")],
    [[1, "来信"]],
  );
  assert.equal(chapterDetails(["甲", "乙"], "来信").size, 0);
  assert.equal(chapterDetails(["甲", "甲"], "甲｜重复").size, 0);
  assert.deepEqual(
    [...chapterDetails(["甲", "乙"], "出发\n到达")],
    [
      [0, "出发"],
      [1, "到达"],
    ],
  );
  const book = initial().books[0],
    c = book.chapters[0];
  c.prosePlan = { summary: "私有", detail: "私有", expanded: false };
  book.prosePlan = {
    settings: "私有",
    chapterTargetWords: "3000",
    targetWords: "100000",
    perspective: "第一人称",
    volumes: [],
  };
  enqueue(book);
  assert.match(brief(c, undefined, book.prosePlan), /私有/);
  c.step.goal = "另一个目标";
  assert.doesNotMatch(brief(c, undefined, book.prosePlan), /私有/);
});
test("损坏的卷章位置、设定、章纲不通过资料库校验", () => {
  const l = initial(),
    book = l.books[0],
    c = book.chapters[0];
  book.plans.push({ ...newPlan(""), outlinePosition: [0, -1] });
  assert.throws(() => decode(JSON.stringify(l)), /草稿/);
  book.plans = [];
  book.prosePlan = { settings: 21 };
  assert.throws(() => decode(JSON.stringify(l)), /写作计划/);
  delete book.prosePlan;
  c.prosePlan = { summary: 3 };
  assert.throws(() => decode(JSON.stringify(l)), /章节计划/);
});
