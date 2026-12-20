import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, initial, decode } from "../src/core/library.ts";
import { studyPlan } from "../src/core/report.ts";
import { pacing, comparePacing } from "../src/core/pacing.ts";
import {
  chapterJob,
  reportJob,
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
test("砚舟原字段段号映射、未评分章节、报告评分补位", () => {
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
