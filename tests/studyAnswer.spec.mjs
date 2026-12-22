import assert from "node:assert/strict";
import test from "node:test";
import { book, chapter } from "../src/core/library.ts";
import { historyText, parseChapter, readJSON } from "../src/core/analysis.ts";
import {
  workbenchChapterJob,
  workbenchReportJob,
  verifyJob,
  readStudyAnswer,
  addStudyAnswer,
} from "../src/core/breakdown.ts";
import { studyPlan } from "../src/core/report.ts";
import {
  studyHash,
  projectZip,
  readProjects,
} from "../src/exchange/breakdown.ts";
import { newStudyProject } from "../src/core/studyCheckpoint.ts";

function sample() {
  const b = book(1);
  b.studySource = true;
  b.studyProject = newStudyProject();
  b.chapters = [{ ...chapter(1), body: "一\n二\n三" }];
  return b;
}
function save(b, job, reply) {
  const output = readStudyAnswer(b, job, reply);
  addStudyAnswer(
    b,
    job,
    {
      task: job.task,
      model: "mock",
      time: Date.now(),
      applied: false,
      inputTokens: 1,
      outputTokens: 1,
    },
    output,
  );
  return JSON.parse(output);
}
test("工作台抢救截断回复，保留非空维度和锚点，忽略空节点和标签，原始档案仍拒绝越界", () => {
  const b = sample(),
    job = workbenchChapterJob(b, b.chapters[0], studyHash);
  const raw = {
    outline: [
      {},
      {
        title: " 转折 ",
        startPara: "2.5",
        endPara: -3,
        tags: [{}, { text: " 引入 " }],
      },
    ],
    rhythm: [{}, { desc: "高潮" }],
    setting: [{ tags: ["渡口", ""] }],
    relations: [
      { from: "甲", to: "乙" },
      { from: "乙", to: "丙" },
      { desc: "失散" },
    ],
    golden: { anchors: [{ quote: "一" }, {}] },
  };
  assert.throws(
    () => parseChapter({ outline: [{ title: "越界", startPara: 9 }] }, 3),
    /起段/,
  );
  const truncated = JSON.stringify(raw).slice(0, -1);
  assert.throws(() => readJSON(truncated), /JSON/);
  const a = save(b, job, "<think>中间文字</think>" + truncated);
  assert.deepEqual(
    a.outline.map((o) => [
      o.id,
      o.title,
      o.startPara,
      o.endPara,
      o.tags.length,
    ]),
    [[2, "转折", 3, 3, 1]],
  );
  assert.equal(a.golden.anchors.length, 1);
  assert.deepEqual(b.studyProject.names, ["甲", "乙", "丙"]);
  const [copy] = readProjects(projectZip(b));
  assert.deepEqual(
    studyPlan(copy, studyHash).items[0].analysis,
    parseChapter(a, 3),
  );
  assert.deepEqual(copy.studyProject.names, b.studyProject.names);
  assert.throws(() => readStudyAnswer(b, job, '{"outline":[]}'), /为空/);
});
test("400段外修改同样使确认失效", () => {
  const b = sample(),
    c = b.chapters[0];
  c.body = "正文\n".repeat(400) + "尾段";
  const j = workbenchChapterJob(b, c, studyHash);
  assert.equal(j.paragraphLimit.total, 401);
  assert.ok(!j.text.includes("尾段"));
  c.body += "修改";
  assert.throws(() => verifyJob(b, j, studyHash), /变化/);
});
test("无曲线的报告也可查看、导出和重新导入，引用仍须属于已拆范围", () => {
  const b = sample();
  save(
    b,
    workbenchChapterJob(b, b.chapters[0], studyHash),
    '{"summary":"启航"}',
  );
  const job = workbenchReportJob(b.name, studyPlan(b, studyHash));
  assert.throws(
    () =>
      readStudyAnswer(
        b,
        job,
        JSON.stringify({
          characterArcs: [{ name: "乙", arc: "离岸", keyChapters: [2] }],
        }),
      ),
    /不存在/,
  );
  const r = save(
    b,
    job,
    '说明如下：{"characterArcs":[{"name":"乙","arc":"离岸","keyChapters":[1]}]}。',
  );
  assert.match(historyText(b.runs[0]), /### 人物弧线/);
  assert.match(studyPlan(b, studyHash).markdown(), /离岸/);
  const [copy] = readProjects(projectZip(b));
  assert.deepEqual(studyPlan(copy, studyHash).review, r);
});
