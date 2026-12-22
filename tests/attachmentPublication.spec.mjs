import test from "node:test";
import assert from "node:assert/strict";
import {
  publication,
  linkKey,
  publishAnswers,
  sameCatalog,
} from "../src/core/attachmentPublication.ts";
import { parseAttachment } from "../src/core/attachmentChapters.ts";
import { researchPlan } from "../src/core/researchPlan.ts";
import { studyPlan } from "../src/core/report.ts";
import { parseChapter } from "../src/core/analysis.ts";
import { studyHash as hash } from "../src/exchange/breakdown.ts";
import { projectRows } from "../src/exchange/studyArchive.ts";

const row = {
  id: "00000001-1111-4111-8111-111111111111",
  filename: "雾港.txt",
  text: "第一章 潮汐\n风从海上来。\n第二章 归来\n渔船靠岸。",
  headingStyle: "auto",
  revision: 1,
};
function prepare() {
  const { book: source } = parseAttachment(row);
  const link = linkKey("scope A", row, hash);
  const gen = publication(source, row, link, hash);
  let result = gen.next();
  while (!result.done) result = gen.next();
  const project = result.value;
  const task = researchPlan(
    source,
    { attachmentId: row.id, revision: 1 },
    "1",
    "fixture",
    false,
    { attachmentId: row.id, scope: "all" },
    [],
    hash,
  );
  for (const item of task.chapters)
    item.output = JSON.stringify(
      parseChapter({ summary: "旧卡" + item.number, score: 4 }, 1),
    );
  task.report = JSON.stringify({
    editorNotes: "开篇的海风与归航呼应",
    pacingCurve: [{ chapterNo: 1, score: 4 }],
  });
  return { project, task, source, link };
}
test("项目独立保存，附件会话与版本隔离，导出拆书表不含本机会话标识", () => {
  const { source, project, link } = prepare();
  assert.ok(sameCatalog(project, source));
  assert.notEqual(source.chapters[0], project.chapters[0]);
  assert.notEqual(link, linkKey("scope B", row, hash));
  assert.notEqual(link, linkKey("scope A", { ...row, revision: 2 }, hash));
  assert.ok(!JSON.stringify(projectRows(project, true)).includes(link));
  project.chapters[1].body += "变化";
  assert.equal(sameCatalog(project, source), false);
  assert.equal(source.chapters[1].body, "渔船靠岸。");
});
test("断点逐章同步，重复写入结果不重复，完整报告需要全部对应", () => {
  const { project, task } = prepare();
  publishAnswers(project, task, hash, 2);
  assert.deepEqual(studyPlan(project, hash).covered, [2]);
  assert.equal(studyPlan(project, hash).review, undefined);
  publishAnswers(project, task, hash);
  publishAnswers(project, task, hash);
  assert.equal(project.runs.length, 3);
  assert.equal(
    studyPlan(project, hash).review.editorNotes,
    "开篇的海风与归航呼应",
  );
});
test("正文变化或有不同的工作台分析时，禁止将任务报告挂到其他版本", () => {
  for (const edited of [true, false]) {
    const { project, task } = prepare();
    if (edited) project.chapters[0].body += "变化";
    else {
      publishAnswers(project, task, hash, 1);
      project.runs[0].output = JSON.stringify(
        parseChapter({ summary: "工作台新卡", score: 4 }, 1),
      );
    }
    publishAnswers(project, task, hash);
    const plan = studyPlan(project, hash);
    assert.equal(
      plan.items[0].analysis?.summary,
      edited ? undefined : "工作台新卡",
    );
    assert.equal(plan.items[1].analysis?.summary, "旧卡2");
    assert.equal(plan.workbenchReview, undefined);
  }
});
