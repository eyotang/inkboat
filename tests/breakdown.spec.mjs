import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, initial, decode } from "../src/core/library.ts";
import { studyPlan } from "../src/core/report.ts";
import { pacing, comparePacing } from "../src/core/pacing.ts";
import {
  chapterJob,
  reportJob,
  workbenchReportJob,
  workbenchChapterJob,
  readStudyAnswer,
  addStudyAnswer,
  verifyJob,
} from "../src/core/breakdown.ts";
import {
  projectZip,
  readProjects,
  studyHash,
} from "../src/exchange/breakdown.ts";
import { unpack, pack } from "../src/exchange/archive.ts";
const path = "idb/breakdown.json";
const plan = (b) => studyPlan(b, studyHash);
const card = {
  summary: "少年登岸",
  score: 4,
  outline: [
    {
      title: "码头",
      text: "转场",
      startPara: 2,
      endPara: 2,
      tags: [{ text: "入局" }],
    },
  ],
  relations: [{ from: "少年", to: "渔翁", relation: "师徒" }],
};
const report = {
  editorNotes: "航程",
  characterArcs: [{ name: "少年", arc: "返航", keyChapters: [1, 3] }],
  foreshadowLedger: [
    { item: "钟声", plantChapter: 1, payoffChapter: 3, status: "recovered" },
  ],
  pacingCurve: [
    { chapterNo: 1, score: 2 },
    { chapterNo: 3, score: 1 },
  ],
};
function apply(b, job, data) {
  const output = readStudyAnswer(b, job, JSON.stringify(data));
  addStudyAnswer(
    b,
    job,
    {
      task: job.task,
      model: "mock",
      time: 1,
      inputTokens: 1,
      outputTokens: 2,
      applied: false,
    },
    output,
  );
}
function sample() {
  const b = book(1);
  b.name = "渡口";
  b.notes = "私有设定";
  b.studyNotes = { 编辑手记: "私有笔记" };
  const c = { ...chapter(1), body: "  少年下船\r\n\n 靠岸  " };
  b.chapters = [c, chapter(2), { ...c, volume: "第二卷" }];
  for (const i of [0, 2])
    apply(b, chapterJob(b, b.chapters[i], studyHash), {
      ...card,
      summary: "登岸" + i,
    });
  apply(b, reportJob(plan(b)), report);
  return b;
}
function change(update) {
  const pkg = unpack(projectZip(sample()));
  const table = JSON.parse(new TextDecoder().decode(pkg.files[path]));
  const [project, first, empty, last] = table.records.map((x) => x.value);
  update(project, first, empty, last, table);
  pkg.files[path] = new TextEncoder().encode(JSON.stringify(table));
  return pack(pkg);
}
test("同题同文分卷 ZIP 往返、重启、原文空行、评分及全书报告，排除手记和设定", () => {
  const b = sample(),
    bytes = projectZip(b),
    pkg = unpack(bytes);
  assert.equal(pkg.meta.counts.idb.breakdown, 1);
  assert.deepEqual(pkg.lib.books, []);
  assert.doesNotMatch(new TextDecoder().decode(pkg.files[path]), /私有/);
  const data = initial();
  data.books = readProjects(bytes);
  const [out] = decode(JSON.stringify(data)).books;
  assert.deepEqual(
    out.chapters.map((c) => [c.title, c.volume, c.body]),
    b.chapters.map((c) => [c.title, c.volume, c.body]),
  );
  assert.equal(plan(out).markdown(), plan(b).markdown());
  assert.match(plan(out).markdown(), /第3章回收/);
  assert.equal(plan(out).items[1].analysis.summary, "登岸2");
  assert.equal(plan(out).items[0].analysis.outline[0].startPara, 2);
  out.chapters[0].body += "！";
  assert.equal(plan(out).review, undefined);
  assert.equal(plan(out).done, 1);
});
test("旧版原字段段号映射、未评分章节、报告评分补位", () => {
  const bytes = change((p, c) => {
    c.analysis.outline = [
      { id: 1, title: "码头", range: "2-2段", text: "转场", tags: [] },
    ];
    delete c.analysis.score;
    delete c.inkboatVolume;
    delete c.inkboatBody;
  });
  const [b] = readProjects(bytes);
  assert.equal(plan(b).items[0].analysis.outline[0].startPara, 2);
  assert.equal(pacing(b, plan(b)).rows[0].source, "全书报告");
});
test("拒绝项目归属、重复章号、段落位置、重复评分、空章回收与非法分数", () => {
  for (const edit of [
    (p, c) => c.projectId++,
    (p) => (p.chapters[1].id = p.chapters[0].id),
    (p) => (p.chapters[2].sortNo = 1),
    (p, c) => (c.paragraphInsightIds = [1, null]),
    (p, c) => (c.paragraphInsightIds = [null, 2]),
    (p, c) => (c.analysis.score = 6),
    (p) => (p.report.pacingCurve[1].chapterNo = 1),
    (p) => (p.report.foreshadowLedger[0].payoffChapter = 2),
    (p) => (p.report.foreshadowLedger[0].status = "pending"),
  ])
    assert.throws(() => readProjects(change(edit)));
});
test("手评分优先，空白不进均分，跨书不足章不补零", () => {
  const b = sample();
  b.chapters[0].pace = 1;
  const left = pacing(b, plan(b)),
    right = pacing(book(2), plan(book(2)));
  assert.deepEqual(
    [left.average, left.count, left.interval, left.tags],
    ["2.5", 2, "2.0", "入局 2 章"],
  );
  const rows = comparePacing(left, right);
  assert.match(rows[0].left, /手评/);
  assert.match(rows[0].right, /未评/);
  assert.equal(rows[2].right, "无此章");
});
test("原版删章后章号有空缺，保留章节卡并预警，不把旧报告映射到新章号", () => {
  const bytes = change((p) => (p.chapters[2].sortNo = 4));
  const warnings = [];
  const [b] = readProjects(bytes, (s) => warnings.push(s));
  assert.equal(plan(b).done, 2);
  assert.equal(plan(b).review, undefined);
  assert.match(warnings[0], /未带入旧全书报告/);
});
test("移动空章不复用已有带绝对章号的报告，旧预览失效", () => {
  const b = sample(),
    before = reportJob(plan(b));
  b.chapters.push(...b.chapters.splice(1, 1));
  assert.equal(plan(b).review, undefined);
  assert.throws(() => verifyJob(b, before, studyHash), /变化/);
  assert.equal(plan(b).done, 2);
});
test("文字汇总与结构化报告在导出和项目回读中互不覆盖", () => {
  const b = sample();
  b.runs.unshift({
    ...b.runs[0],
    study: plan(b).summaryKey,
    output: "额外文字汇总",
  });
  assert.match(plan(b).markdown(), /额外文字汇总/);
  assert.equal(plan(b).review.editorNotes, "航程");
  const [back] = readProjects(projectZip(b));
  assert.equal(plan(back).review.editorNotes, "航程");
  assert.doesNotMatch(plan(back).markdown(), /额外文字汇总/);
});
test("非法段号、生成缺评分、超过输入上限，不记完成", () => {
  const b = book(1),
    c = b.chapters[0];
  c.body = "小舟";
  const j = chapterJob(b, c, studyHash);
  assert.throws(() => apply(b, j, card), /起段/);
  assert.throws(() => apply(b, j, { summary: "缺评分" }), /强度/);
  c.body = "文".repeat(60001);
  assert.throws(() => chapterJob(b, c, studyHash), /60000/);
  assert.equal(plan(b).done, 0);
});
test("大卡片超过输入限制时使用细纲和节奏，不混入正文与完整节点", () => {
  const b = sample();
  for (const c of b.chapters.filter((c) => c.body))
    apply(b, chapterJob(b, c, studyHash), {
      ...card,
      summary: "舟行",
      rhythm: [{ label: "悬念", value: "强" }],
      setting: [{ name: "秘密地点", desc: "山".repeat(31000) }],
    });
  const job = reportJob(plan(b));
  assert.ok(job.text.length < 60000);
  assert.match(job.text, /舟行/);
  assert.match(job.text, /悬念/);
  assert.doesNotMatch(job.text, /秘密地点|少年下船/);
  assert.deepEqual(job.numbers, [1, 3]);
});
test("超长细纲分段保存，引用不越段，无漏章，无提前全书报告", () => {
  const b = sample();
  for (const c of b.chapters.filter((c) => c.body))
    apply(b, chapterJob(b, c, studyHash), {
      ...card,
      summary: "雪".repeat(31000),
    });
  const sections = plan(b).sections();
  assert.deepEqual(
    sections.map((s) => s.numbers),
    [[1], [3]],
  );
  for (const s of sections) {
    const job = reportJob(plan(b), s.key);
    assert.ok(job.text.length <= 60000);
    assert.throws(() => apply(b, job, report), /不存在/);
    apply(b, job, {
      editorNotes: "分段小结" + s.numbers[0],
      pacingCurve: [{ chapterNo: s.numbers[0], score: 4 }],
    });
  }
  assert.equal(plan(b).review, undefined);
  assert.equal(plan(b).full, undefined);
  const text = plan(b).markdown();
  assert.match(text, /分段小结1/);
  assert.match(text, /分段小结3/);
  assert.doesNotMatch(text, /## 全书报告/);
  const old = reportJob(plan(b), sections[0].key);
  b.chapters[0].body += "新句";
  assert.throws(() => verifyJob(b, old, studyHash), /重新预览/);
  assert.doesNotMatch(plan(b).markdown(), /分段小结/);
});
test("拆书进度只保留题文摘要与已知状态，旧稿兼容，结构错误阻止重开", () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  assert.doesNotThrow(() => decode(JSON.stringify(lib)));
  for (const work of [
    null,
    { key: "x", state: "pending" },
    { key: "a".repeat(64), state: "unknown" },
  ]) {
    c.studyWork = work;
    assert.throws(() => decode(JSON.stringify(lib)), /拆书进度/);
  }
});

test("九段拆书提示词按章序、全书范围和材料填充，修改温度及文本会使旧预览失效", () => {
  const b = sample();
  b.chapters.push({ ...chapter(4), body: "第四章原文" });
  const edits = {
    "breakdown.system": {
      text: "审读 {{JSON形状}} 规则 {{补充要求}}",
      temperature: 0,
    },
    "breakdown.chapterShape": { text: "自定单章格式" },
    "breakdown.goldenShape": { text: "前三章格式$&" },
    "breakdown.reportShape": { text: "自定报告格式" },
    "breakdown.chapterNote": { text: "单章规则" },
    "breakdown.goldenNote": { text: "前三章规则" },
    "breakdown.reportNote": { text: "报告规则" },
    "breakdown.chapterTask": { text: "单章任务" },
    "breakdown.reportTask": { text: "汇总任务" },
  };
  const one = chapterJob(b, b.chapters[0], studyHash, edits),
    four = chapterJob(b, b.chapters[3], studyHash, edits);
  for (const job of [one, four]) {
    assert.equal(job.temperature, 0);
    for (const token of ["审读", "自定单章格式", "单章规则", "单章任务"])
      assert.ok(job.text.includes(token));
    assert.doesNotMatch(job.text, /报告格式|汇总任务|私有/);
  }
  assert.ok(one.text.includes("前三章格式$&"));
  assert.ok(one.text.includes("前三章规则"));
  assert.doesNotMatch(four.text, /前三章/);
  const summary = reportJob(plan(sample()), undefined, edits);
  for (const token of ["自定报告格式", "报告规则", "汇总任务"])
    assert.ok(summary.text.includes(token));
  assert.doesNotMatch(summary.text, /自定单章格式|少年下船|私有/);
  verifyJob(b, one, studyHash, edits);
  edits["breakdown.system"].temperature = 0.15;
  assert.throws(() => verifyJob(b, one, studyHash, edits), /温度已变化/);
  edits["breakdown.system"].temperature = 0;
  edits["breakdown.chapterTask"].text = "调整后";
  assert.throws(() => verifyJob(b, one, studyHash, edits), /重新预览/);
  edits["breakdown.chapterTask"].text = "超".repeat(60000);
  assert.throws(() => chapterJob(b, b.chapters[0], studyHash, edits), /60000/);
});

test("工作台按已拆卡显示报告，新卡写入后不沿用旧范围，正文与自定义指令均受快照保护",()=>{
  const b=sample();
  b.chapters[1].body="未拆原稿";
  const edits={"breakdown.reportTask":{text:"整理回声"},"breakdown.system":{text:"{{JSON形状}} {{补充要求}}",temperature:0.36}};
  const job=workbenchReportJob(b.name,plan(b),edits);
  assert.deepEqual(job.numbers,[1,3]);
  assert.equal(job.temperature,0.36);
  assert.ok(job.messages.user.endsWith("【任务】整理回声"));
  assert.doesNotMatch(job.text,/未拆原稿|私有笔记|私有设定|少年下船/);
  assert.throws(()=>verifyJob(b,job,studyHash,{}),/变化/);
  verifyJob(b,job,studyHash,edits);
  apply(b,job,report);
  const saved=plan(b);
  assert.equal(saved.review,undefined);
  assert.equal(saved.workbenchReview.editorNotes,"航程");
  assert.match(saved.markdown(),/全书拆解报告 · 第1、3章/);
  const [copy]=readProjects(projectZip(b));
  assert.equal(plan(copy).workbenchReview.editorNotes,"航程");
  apply(b,chapterJob(b,b.chapters[1],studyHash),{summary:"补齐",score:2});
  assert.equal(plan(b).workbenchReview,undefined);
  assert.throws(()=>verifyJob(b,job,studyHash,edits),/变化/);
});

test("工作台按书名和章号复核单章预览，原版无评分章节卡可往返",()=>{
  const b=sample(), c=b.chapters[0];
  const job=workbenchChapterJob(b,c,studyHash);
  assert.equal(job.temperature,0.35);
  assert.ok(job.messages.system.includes('"golden"'));
  assert.ok(!job.messages.system.includes('"score"'));
  assert.throws(()=>verifyJob(b,job,studyHash,{"breakdown.chapterTask":{text:"处理正文"}}),/变化/);
  assert.throws(()=>verifyJob({...b,name:"换书名"},job,studyHash),/变化/);
  assert.throws(()=>apply(b,job,{summary:"坏分数",score:6}),/强度/);
  apply(b,job,{summary:"不评分",outline:[{title:"启程",startPara:1,endPara:1}]});
  const [copy]=readProjects(projectZip(b));
  assert.equal(plan(copy).items[0].analysis.summary,"不评分");
  assert.equal(plan(copy).items[0].analysis.score,undefined);
});
