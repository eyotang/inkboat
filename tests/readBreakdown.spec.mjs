import test from "node:test";
import assert from "node:assert/strict";
import { book, chapter, initial, decode } from "../src/core/library.ts";
import { studyPlan } from "../src/core/report.ts";
import {
  addStudyAnswer,
  chapterJob,
  reportJob,
  readStudyAnswer,
} from "../src/core/breakdown.ts";
import {
  projectZip,
  readProjects,
  studyHash,
} from "../src/exchange/breakdown.ts";
import {
  readBreakdown,
  validateBreakdown,
  breakdownFields,
} from "../src/core/readBreakdown.ts";

const projectId = "2";
const metadata = {
  model: "mock",
  time: 1,
  inputTokens: 0,
  outputTokens: 0,
  applied: false,
};
function apply(project, job, data) {
  const answer = readStudyAnswer(project, job, JSON.stringify(data));
  addStudyAnswer(project, job, { task: job.task, ...metadata }, answer);
}
function analyze(project, n) {
  apply(project, chapterJob(project, project.chapters[n - 1], studyHash), {
    summary: "第" + n + "章卡片",
    score: 3,
    outline: [{ title: "回忆", text: "伏笔", startPara: 1, endPara: 1 }],
  });
}
function report(project, partial = false) {
  const plan = studyPlan(project, studyHash);
  const job = reportJob(plan, partial ? plan.sections()[0].key : undefined);
  apply(project, job, {
    editorNotes: partial ? "阶段结论" : "整体结论",
    pacingCurve: job.numbers.map((chapterNo) => ({ chapterNo, score: 2 })),
  });
}
function fixture(count = 2) {
  const data = initial(),
    owner = data.books[0];
  owner.name = "普通书稿";
  owner.chapters[0].body = "绝密正文";
  analyze(owner, 1);
  report(owner);
  const other = {
    ...book(3),
    localBookId: 3,
    name: "未登记旧书",
    studyNotes: { 编辑手记: "私密" },
  };
  const reference = {
    ...book(2),
    name: "旅程",
    localBookId: 2,
    studySource: true,
    notes: "私密设定",
    jot: "私密随手记",
    studyNotes: { 编辑手记: "私密手记" },
  };
  reference.chapters = Array.from({ length: count }, (_, i) => ({
    ...chapter(i + 1),
    body: "旅程第" + (i + 1) + "段",
    history: ["私密历史"],
  }));
  data.books.push(reference, other);
  const read = (args = {}) =>
    JSON.parse(readBreakdown(data.books, owner, args, studyHash));
  return { data, owner, reference, read };
}
test("协议字段与参数互斥，不能用附件别名、浮点数、负数或隐藏参数绕开项目范围", () => {
  assert.deepEqual(Object.keys(breakdownFields).sort(), [
    "attachmentId",
    "catalogOffset",
    "chapterId",
    "chapterNo",
    "characterOffset",
    "includeSource",
    "paragraphFrom",
    "projectId",
    "taskId",
  ]);
  for (const bad of [
    null,
    [],
    { attachmentId: "2" },
    { projectId: "2", attachmentId: "../../book" },
    { projectId: "0" },
    { projectId: 2 },
    { projectId: "02" },
    { projectId: "9007199254740993" },
    { chapterNo: 1 },
    { projectId, chapterNo: 0 },
    { projectId, chapterId: 1 },
    { projectId, chapterNo: 1, chapterId: "1" },
    { projectId, chapterNo: 1, includeSource: "true" },
    { projectId, includeSource: true },
    { projectId, chapterNo: 1, characterOffset: 0 },
    { projectId, chapterNo: 1, paragraphFrom: 1 },
    { projectId, chapterNo: 1, includeSource: true, paragraphFrom: 0 },
    { projectId, chapterNo: 1, includeSource: true, characterOffset: -1 },
    { catalogOffset: 1 },
    { projectId, catalogOffset: 1.5 },
    { projectId, catalogOffset: -1 },
    { projectId, chapterNo: 1, catalogOffset: 0 },
    { projectId, taskId: "fake" },
    { projectId, prepare: true },
    { projectId, chapterIds: [1] },
    { projectId, sessionId: "私有" },
  ])
    assert.throws(() => validateBreakdown(bad));
});
test("只允许明确登记的导入项目；普通作品即使有分析和报告也不可读，删除或编号冲突后拒绝", () => {
  const { data, owner, reference, read } = fixture();
  const before = JSON.stringify(data);
  assert.deepEqual(
    read().map((b) => b.title),
    ["旅程"],
  );
  assert.doesNotMatch(
    JSON.stringify(read()),
    /普通书稿|未登记|绝密|私密|旅程第/,
  );
  assert.doesNotMatch(JSON.stringify(read({ projectId })), /私密|旅程第/);
  for (const id of ["1", "3", "4"]) {
    assert.throws(
      () => read({ projectId: id, chapterNo: 1, includeSource: true }),
      /尚未导入/,
    );
    assert.throws(
      () => read({ taskId: "study-" + id + "-" + "a".repeat(64) }),
      /尚未导入/,
    );
  }
  assert.equal(JSON.stringify(data), before);
  assert.throws(
    () => readBreakdown([reference], owner, {}, studyHash),
    /已移除/,
  );
  data.books[2].localBookId = reference.localBookId;
  assert.deepEqual(read(), []);
  assert.throws(() => read({ projectId }), /尚未导入/);
  data.books.pop();
  reference.studySource = false;
  assert.deepEqual(read(), []);
});
test("目录每页 100 章，章号从 1 起，未请求原文时无正文片段", () => {
  const { read } = fixture(201);
  for (const [offset, count, next] of [
    [0, 100, 100],
    [100, 100, 200],
    [200, 1, null],
    [201, 0, null],
  ]) {
    const page = read({ projectId, catalogOffset: offset });
    assert.equal(page.chapters.length, count);
    assert.equal(page.totalChapters, 201);
    assert.equal(page.nextCatalogOffset, next);
    if (count) assert.equal(page.chapters[0].sortNo, offset + 1);
    assert.doesNotMatch(JSON.stringify(page), /旅程第|私密/);
  }
  const last = read({ projectId, chapterId: "201" });
  assert.deepEqual(
    last,
    read({ projectId, chapterNo: 201, includeSource: false }),
  );
  assert.equal(last.analysis, null);
  assert.equal(last.status, "wait");
  assert.ok(!("paragraphs" in last));
  assert.throws(() => read({ projectId, chapterNo: 202 }), /章节不属于/);
});
test("原文每页至多 30 段和 10000 码点，去除空段，跨代理对、整页末尾可续读", () => {
  const { reference, read } = fixture();
  reference.chapters[0].body =
    "  首段 \r\n\n" +
    "🌊".repeat(10000) +
    " \n" +
    Array.from({ length: 30 }, (_, i) => "行" + i).join("\n");
  reference.chapters[1].body = " ";
  const args = { projectId, chapterNo: 1, includeSource: true };
  const first = read(args);
  assert.equal(first.paragraphs[0].text, "首段");
  assert.equal(first.paragraphs[1].text, "🌊".repeat(9998));
  assert.deepEqual(first.next, { paragraphFrom: 2, characterOffset: 9998 });
  const second = read({ ...args, ...first.next });
  assert.deepEqual(second.paragraphs[0], {
    paragraph: 2,
    offset: 9998,
    text: "🌊🌊",
  });
  assert.equal(second.paragraphs.length, 30);
  assert.deepEqual(second.next, { paragraphFrom: 32, characterOffset: 0 });
  const last = read({ ...args, ...second.next });
  assert.deepEqual(last.paragraphs, [
    { paragraph: 32, offset: 0, text: "行29" },
  ]);
  assert.equal(last.next, null);
  assert.deepEqual(read({ ...args, paragraphFrom: 2 }).next, {
    paragraphFrom: 3,
    characterOffset: 0,
  });
  assert.throws(() => read({ ...args, paragraphFrom: 33 }), /原文位置/);
  assert.throws(() => read({ ...args, characterOffset: 2 }), /字符位置/);
  assert.throws(() => read({ ...args, chapterNo: 2 }), /原文位置/);
});
test("导入原版拆书包并重启后读取逐章卡片与整书报告；不回传手记和历史，不写入状态", () => {
  const { data, reference } = fixture();
  analyze(reference, 1);
  analyze(reference, 2);
  report(reference);
  const [imported] = readProjects(projectZip(reference));
  data.books[1] = {
    ...imported,
    studySource: true,
    localBookId: 2,
    notes: "私密设定",
    studyNotes: { 编辑手记: "私密批注" },
  };
  const { books } = decode(JSON.stringify(data)),
    owner = books[0];
  const read = (args) =>
    JSON.parse(readBreakdown(books, owner, args, studyHash));
  const before = JSON.stringify(books),
    catalog = read({ projectId });
  assert.equal(catalog.progress, 100);
  assert.equal(catalog.report.editorNotes, "整体结论");
  assert.equal(catalog.tasks.length, 1);
  assert.ok(!("report" in catalog.tasks[0]));
  const { taskId } = catalog.tasks[0];
  const task = read({ taskId });
  assert.equal(task.report.editorNotes, "整体结论");
  assert.equal(task.done, 2);
  assert.equal(task.status, "completed");
  const first = read({ taskId, chapterNo: 1 });
  assert.equal(first.analysis.summary, "第1章卡片");
  assert.equal(first.sourceChanged, false);
  assert.equal(first.chapter.done, true);
  const second = read({ projectId, chapterNo: 2 });
  assert.equal(second.analysis.summary, "第2章卡片");
  assert.doesNotMatch(
    JSON.stringify([catalog, task, first, second]),
    /私密|旅程第|普通书稿/,
  );
  const page = read({ projectId, taskId, chapterId: "2", includeSource: true });
  assert.equal(page.paragraphs[0].text, "旅程第2段");
  assert.throws(() => read({ projectId: "3", taskId }), /范围/);
  assert.equal(JSON.stringify(books), before);
  const withoutHash = JSON.parse(
    readBreakdown(books, owner, { projectId, chapterNo: 1 }),
  );
  assert.equal(withoutHash.analysis, null);
  books[1].chapters.reverse();
  assert.throws(() => read({ taskId }), /过期/);
  assert.equal(read({ projectId, chapterNo: 1 }).analysis.summary, "第2章卡片");
  books[1].chapters[0].body = "新正文";
  assert.equal(read({ projectId, chapterNo: 1 }).analysis, null);
  assert.equal(read({ projectId }).report, null);
});
test("部分章节报告只允许选择已分析的实际章号；修改章节后失效", () => {
  const { reference, read } = fixture(4);
  for (const n of [1, 3]) analyze(reference, n);
  report(reference, true);
  const catalog = read({ projectId });
  assert.equal(catalog.progress, 50);
  assert.equal(catalog.report, null);
  assert.equal(catalog.tasks[0].total, 2);
  const { taskId } = catalog.tasks[0];
  assert.equal(read({ taskId }).report.editorNotes, "阶段结论");
  assert.equal(read({ taskId, chapterNo: 3 }).analysis.summary, "第3章卡片");
  assert.throws(
    () => read({ taskId, chapterNo: 2, includeSource: true }),
    /任务范围/,
  );
  reference.chapters[2].title = "题名已更新";
  assert.throws(() => read({ taskId }), /过期/);
  assert.deepEqual(read({ projectId }).tasks, []);
});
test("旧版文字拆解与汇总需要源文匹配，损坏的结构化内容不得当作纯文字返回", () => {
  const { reference, read } = fixture(1);
  const plan = () => studyPlan(reference, studyHash);
  reference.runs.push({
    ...metadata,
    task: "拆解",
    study: plan().items[0].key,
    output: "旧文字章节卡",
  });
  reference.runs.push({
    ...metadata,
    task: "全书报告",
    study: plan().summaryKey,
    output: "旧文字报告",
  });
  assert.equal(read({ projectId, chapterNo: 1 }).analysis, "旧文字章节卡");
  assert.equal(read({ projectId }).report, "旧文字报告");
  reference.runs[0].output = '{"private":"私密"}';
  assert.doesNotMatch(
    JSON.stringify(read({ projectId, chapterNo: 1 })),
    /私密/,
  );
  assert.equal(read({ projectId }).report, null);
});
