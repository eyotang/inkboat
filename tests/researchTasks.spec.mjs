import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, book, chapter, decode } from "../src/core/library.ts";
import { createResearchTasks } from "../src/state/researchTasks.ts";
import { validateResearch } from "../src/core/researchTask.ts";
import { studyPlan } from "../src/core/report.ts";
import { studyHash } from "../src/exchange/breakdown.ts";
import { readAttachment } from "../src/core/readBreakdown.ts";
const tick = () => new Promise((resolve) => setImmediate(resolve));
const until = async (predicate) => {
  for (let n = 0; n < 100; n++) {
    await tick();
    if (predicate()) return;
  }
  assert.fail("任务没有进入预期状态");
};
const deferred = () => Promise.withResolvers();
const attach = "4b63bb65-0938-4e3b-9a85-428d641ba333";
const fake = "research-" + attach;
const all = { projectId: "2", scope: "all" };
const distill = { ...all, skillName: "海上写法" };
function library(count = 3) {
  const data = initial(),
    owner = data.books[0];
  owner.name = "写作工程";
  owner.chapters[0].body = "不应发送的本书原文";
  const ref = { ...book(2), studySource: true, localBookId: 2, name: "夜渡" };
  ref.notes = "本书手记不能发送";
  ref.chapters = Array.from({ length: count }, (_, i) => ({
    ...chapter(i + 1),
    body: "港口第" + (i + 1) + "夜\n风吹过灯塔。",
  }));
  data.lastBookId = 2;
  data.books.push(ref);
  return data;
}
function reply({ task, model, prompt }) {
  const numbers = Array.from(prompt.matchAll(/"章号":(\d+)/g), (m) =>
    Number(m[1]),
  );
  const value =
    task === "拆解"
      ? {
          summary: "第" + numbers.at(-1) + "章回望",
          score: 4,
          outline: [{ title: "登岸", text: "入场", startPara: 1, endPara: 1 }],
        }
      : task === "全书报告"
        ? {
            editorNotes: "港湾回声",
            pacingCurve: numbers.map((chapterNo) => ({ chapterNo, score: 4 })),
          }
        : { summary: "主角望灯", pitch: "夜晚航行", cards: [], items: [] };
  return {
    task,
    model,
    time: Date.now(),
    inputTokens: 1,
    outputTokens: 3,
    applied: false,
    output: JSON.stringify(value),
  };
}
function fixture({ data = library(), answer = reply, attachment, drain } = {}) {
  const [owner, ref] = data.books;
  const versions = [],
    calls = [];
  let revision = 0;
  const session = {
    data: Object.assign(() => data, {
      set: (v) => {
        data = v;
      },
    }),
    b: () => data.books[data.index],
    ready: () => true,
    failed: () => false,
    edit(fn) {
      fn();
      versions.push(JSON.stringify(data));
      revision++;
    },
    repo: {
      current: () => revision,
      drain: async () =>
        drain?.(versions) ?? { primary: "saved", copy: "saved", revision },
    },
  };
  const run = (model, prompt, task, { signal, recordBook }) => {
    const call = { model, prompt, task, signal, recordBook };
    calls.push(call);
    return answer(call, calls.length);
  };
  const tasks = createResearchTasks(session, run, attachment);
  const plan = (
    args = all,
    name = "run_breakdown",
    thread = "1",
    model = "mock",
  ) => tasks.prepare(owner, thread, model, name, args);
  const start = (args = all, name, thread, model) => {
    const review = plan(args, name, thread, model);
    tasks.accept(review);
    return review.task;
  };
  const control = (t, action, thread = "1") =>
    tasks.accept(plan({ taskId: t.id, action }, "control_task", thread));
  const query = (args, thread = "1") =>
    JSON.parse(tasks.read(owner, thread, args));
  return {
    data,
    session,
    owner,
    ref,
    versions,
    calls,
    tasks,
    plan,
    start,
    control,
    query,
  };
}
test("参数与来源门禁，普通作品和未核对的附件不可读，确认前不调用模型", () => {
  const f = fixture();
  for (const args of [
    {},
    { projectId: "2" },
    { ...all, extra: "x" },
    { ...all, chapterIds: ["1"] },
    { ...all, fromChapter: 1 },
    { ...all, attachmentId: attach },
    { projectId: "02", scope: "all" },
    { projectId: "2", chapterIds: [] },
    { projectId: "2", chapterIds: ["1", "1"] },
    { projectId: "2", chapterIds: [1] },
    { projectId: "2", fromChapter: 3, toChapter: 2 },
    { projectId: "2", toChapter: 1.5 },
    { ...all, reanalyze: "yes" },
    { ...all, modelCode: "外部模型" },
    { ...all, confirmedTarget: {} },
  ])
    assert.throws(() => validateResearch("run_breakdown", args));
  for (const args of [
    { ...distill, calibration: 6 },
    { ...distill, skillName: "../" },
    { ...distill, reanalyze: true },
  ])
    assert.throws(() => validateResearch("run_distillation", args));
  for (const args of [
    { action: "cancel" },
    { taskId: fake, action: "start" },
    { taskId: fake, action: "pause", thread: "1" },
  ])
    assert.throws(() => validateResearch("control_task", args));
  for (const args of [
    { ...all, projectId: "1" },
    { projectId: "2", toChapter: 4 },
    { attachmentId: attach, scope: "all" },
  ])
    assert.throws(() => f.plan(args));
  assert.throws(
    () => f.plan(all, "run_breakdown", "1", "[远程:claude] fixture"),
    /本机/,
  );
  const preview = f.plan();
  assert.equal(preview.task.chapters.length, 3);
  assert.equal(f.calls.length, 0);
  assert.equal(f.versions.length, 0);
  f.ref.chapters[0].body += "已修改";
  assert.throws(() => f.tasks.accept(preview), /重新预览/);
  assert.equal(f.calls.length, 0);
  assert.equal(f.owner.researchTasks, undefined);
});
test("离散范围排序、逐章与任务查询、报告按实际章号引用；无额外原文或其他材料", async () => {
  const f = fixture();
  const t = f.start({ projectId: "2", chapterIds: ["3", "1"] });
  assert.equal(f.query({ taskId: t.id }).status, "running");
  assert.throws(() => f.control(t, "pause", "2"), /本会话/);
  assert.throws(() => f.query({ taskId: t.id }, "2"), /本会话/);
  assert.throws(() => f.plan(), /已有相关任务/);
  await until(() => t.status === "completed");
  assert.deepEqual(
    t.chapters.map((c) => c.number),
    [1, 3],
  );
  assert.deepEqual(
    f.calls.map((c) => c.task),
    ["拆解", "拆解", "全书报告"],
  );
  assert.doesNotMatch(JSON.stringify(f.calls), /港口第2夜|本书原文|本书手记/);
  assert.equal(
    f.versions.some((raw) => JSON.parse(raw).books[1].runs.length === 1),
    true,
  );
  assert.equal(studyPlan(f.ref, studyHash).done, 2);
  assert.equal(studyPlan(f.ref, studyHash).full, undefined);
  assert.equal(f.query({ projectId: "2" }).tasks[0].taskId, t.id);
  const task = f.query({ taskId: t.id });
  assert.equal(task.done, 2);
  assert.deepEqual(
    task.report.pacingCurve.map((p) => p.chapterNo),
    [1, 3],
  );
  assert.throws(
    () => f.query({ taskId: t.id, chapterNo: 2, includeSource: true }),
    /范围/,
  );
  const detail = f.query({ taskId: t.id, chapterId: "3" });
  assert.equal(detail.analysis.summary, "第3章回望");
  assert.equal(detail.paragraphs, undefined);
  assert.equal(
    f.query({ taskId: t.id, chapterNo: 3, includeSource: true }).paragraphs[0]
      .text,
    "港口第3夜",
  );
  assert.doesNotMatch(JSON.stringify(f.owner.researchTasks), /港口第3夜/);
  assert.equal(
    decode(f.versions.at(-1)).books[0].researchTasks[0].status,
    "completed",
  );
  f.ref.chapters.reverse();
  assert.throws(() => f.query({ taskId: t.id }), /变化/);
});
test("复用、重拆和已完成整书报告写入本机拆书项目，确认可覆盖预设", async () => {
  const f = fixture();
  const first = f.start({ projectId: "2", fromChapter: 1, toChapter: 2 });
  await until(() => first.status === "completed");
  const t = f.start();
  await until(() => t.status === "completed");
  assert.equal(t.chapters.filter((c) => c.reused).length, 2);
  assert.equal(f.calls.length, 5);
  assert.equal(studyPlan(f.ref, studyHash).review.editorNotes, "港湾回声");
  const reuse = f.plan({ ...all, reanalyze: true });
  f.tasks.accept(reuse, false);
  await until(() => reuse.task.status === "completed");
  assert.equal(f.calls.length, 6);
  const redo = f.plan();
  f.tasks.accept(redo, true);
  await until(() => redo.task.status === "completed");
  assert.equal(f.calls.length, 10);
  assert.throws(() => f.tasks.accept(redo), /重新核对/);
  assert.throws(() => f.control(redo.task, "resume"), /状态/);
});
test("暂停在当前章保存后生效，重启无自动请求，继续沿用原模型与未完成范围", async () => {
  const wait = deferred();
  const f = fixture({
    answer: async (c) => {
      await wait.promise;
      return reply(c);
    },
  });
  const t = f.start(all, "run_breakdown", "1", "指定本机模型");
  await until(() => f.calls.length === 1);
  f.control(t, "pause");
  assert.equal(t.status, "pausing");
  wait.resolve();
  await until(() => t.status === "paused");
  assert.equal(f.calls.length, 1);
  assert.equal(f.ref.runs.length, 1);
  const g = fixture({ data: decode(f.versions.at(-1)) }),
    next = g.owner.researchTasks[0];
  await tick();
  assert.equal(g.calls.length, 0);
  g.control(next, "resume");
  await until(() => next.status === "completed");
  assert.deepEqual(
    g.calls.map((c) => c.task),
    ["拆解", "拆解", "全书报告"],
  );
  assert.ok(g.calls.every((c) => c.model === "指定本机模型"));
  assert.equal(g.ref.runs.length, 4);
});
test("强制关闭后运行中任务按已暂停恢复，旧请求迟到不得落盘；取消保留已完成项", async () => {
  const wait = deferred(),
    pending = deferred();
  const f = fixture({
    answer: async (c, n) => {
      if (n === 2) await wait.promise;
      return reply(c);
    },
  });
  f.start();
  await until(() => f.calls.length === 2);
  f.tasks.dispose();
  assert.ok(f.calls[1].signal.aborted);
  const g = fixture({
    data: decode(f.versions.at(-1)),
    answer: async (c) => {
      await pending.promise;
      return reply(c);
    },
  });
  const t = g.owner.researchTasks[0];
  assert.equal(t.status, "paused");
  g.control(t, "resume");
  await until(() => g.calls.length === 1);
  g.control(t, "cancel");
  assert.ok(g.calls[0].signal.aborted);
  wait.resolve();
  pending.resolve();
  await tick();
  assert.equal(f.ref.runs.length, 1);
  assert.equal(g.ref.runs.length, 1);
  assert.equal(t.status, "cancelled");
  assert.equal(g.query({ taskId: t.id }).done, 1);
  assert.throws(() => g.control(t, "resume"), /状态/);
});
test("存档未成功就不发请求，模型坏结果可重试，改稿后拒绝恢复", async () => {
  const f = fixture({ drain: () => ({ primary: "saved", copy: "failed" }) });
  const t = f.start();
  await until(() => t.status === "failed");
  assert.equal(f.calls.length, 0);
  assert.match(t.error, /存档/);
  const g = fixture({
    answer: (c, n) =>
      n === 1 ? { ...reply(c), output: "无效响应" } : reply(c),
  });
  const bad = g.start();
  await until(() => bad.status === "failed");
  assert.equal(g.ref.runs.length, 0);
  g.control(bad, "resume");
  await until(() => bad.status === "completed");
  const h = fixture({
    answer: () => {
      throw Error("模型故障");
    },
  });
  const stopped = h.start();
  await until(() => stopped.status === "failed");
  h.ref.chapters[0].body = "新稿";
  assert.throws(() => h.control(stopped, "resume"), /变化/);
  assert.equal(h.calls.length, 1);
});
test("源书改稿、撤回导入标记、删除会话时中止，迟到结果不覆盖", async () => {
  for (const mutate of [
    (f) => (f.ref.chapters[1].body = "另一个版本"),
    (f) => (f.ref.studySource = false),
    (f) => (f.owner.researchTasks = []),
  ]) {
    const wait = deferred();
    const f = fixture({
      answer: async (c) => {
        await wait.promise;
        return reply(c);
      },
    });
    f.start();
    await until(() => f.calls.length === 1);
    mutate(f);
    wait.resolve();
    await tick();
    assert.equal(f.calls.length, 1);
    assert.equal(f.ref.runs.length, 0);
  }
});
test("拆解超长章时能复用已存片段，长行跨 Unicode 边界且保留真实段号", async () => {
  const data = library(1);
  data.books[1].chapters[0].body = "第" + "🌊".repeat(6002) + "\n收尾";
  const f = fixture({
    data,
    answer: (c, n) => {
      if (n === 2) throw Error();
      return reply(c);
    },
  });
  const t = f.start();
  await until(() => t.status === "failed");
  assert.equal(t.cache.length, 1);
  assert.doesNotMatch(f.calls[0].prompt, /\\ud8|\\ud9|\\uda|\\udb/);
  const g = fixture({ data: decode(f.versions.at(-1)) }),
    r = g.owner.researchTasks[0];
  g.control(r, "resume");
  await until(() => r.status === "completed");
  assert.equal(g.calls.length, 2);
  assert.equal(JSON.parse(r.chapters[0].output).outline.length, 2);
});
test("会话附件只保存结果，既可查单章选段也可复用，不会写入普通书或跨修订读取", async () => {
  const ref = library(1).books[1];
  let version = 1;
  const check = (_, thread, id) => {
    if (thread !== "1" || id !== attach) throw Error("附件不存在");
  };
  const attachment = {
    resolve(...args) {
      check(...args);
      return ref;
    },
    revision(...args) {
      check(...args);
      return version;
    },
    read(args) {
      return readAttachment(
        ref,
        { id: attach, revision: version, notes: [], title: ref.name },
        args,
      );
    },
  };
  const f = fixture({ attachment });
  const t = f.start({ attachmentId: attach, scope: "all" });
  await until(() => t.status === "completed");
  assert.equal(ref.runs.length, 0);
  assert.equal(f.ref.runs.length, 0);
  assert.ok(!t.target.projectId);
  assert.equal(f.query({ attachmentId: attach }).tasks[0].taskId, t.id);
  assert.equal(
    f.query({ attachmentId: attach, chapterNo: 1 }).analysis.score,
    4,
  );
  assert.equal(
    f.query({ taskId: t.id, chapterNo: 1, includeSource: true }).paragraphs[0]
      .text,
    "港口第1夜",
  );
  const another = f.plan({ attachmentId: attach, scope: "all" });
  assert.equal(another.task.chapters[0].reused, true);
  assert.throws(
    () => f.plan({ attachmentId: attach, scope: "all" }, "run_breakdown", "2"),
    /附件/,
  );
  version++;
  assert.throws(() => f.tasks.accept(another), /变化|重新/);
  assert.throws(() => f.query({ taskId: t.id }), /变化/);
  assert.equal(f.tasks.read(f.owner, "1", { attachmentId: attach }), undefined);
});
test("文风蒸馏按步骤存档，失败重启复用，技能和样本写入发起书，避免覆盖同名技能", async () => {
  const f = fixture({
    data: library(1),
    answer: (c, n) => {
      if (n === 2) throw Error();
      return reply(c);
    },
  });
  const t = f.start(distill, "run_distillation");
  await until(() => t.status === "failed");
  assert.equal(t.calibration, 0);
  assert.equal(t.cache?.length, 1);
  const g = fixture({ data: decode(f.versions.at(-1)) }),
    next = g.owner.researchTasks[0];
  g.control(next, "resume");
  await until(() => next.status === "completed" || next.status === "failed");
  assert.equal(next.status, "completed", next.error);
  assert.equal(g.owner.skills[0].name, "海上写法");
  assert.ok(
    g.owner.skills[0].files.some(
      (item) => item.path === "references/examples.json",
    ),
  );
  assert.equal(g.ref.skills.length, 0);
  assert.ok(!g.calls.some((c) => c.prompt === f.calls[0].prompt));
  assert.equal(decode(g.versions.at(-1)).books[0].skills[0].name, "海上写法");
  assert.throws(() => g.plan(distill, "run_distillation"), /同名技能/);
  const long = fixture({ data: library(10) });
  assert.equal(long.plan(distill, "run_distillation").task.calibration, 2);
  assert.equal(
    long.plan({ ...distill, calibration: 0 }, "run_distillation").task
      .calibration,
    0,
  );
});
test("持久化任务拒绝不合法来源、重复编号、损坏结果与远程模型", async () => {
  const f = fixture();
  const t = f.start();
  await until(() => t.status === "completed");
  for (const mutate of [
    (row) => (row.target.projectId = "别的书"),
    (row) => (row.chapters[1].number = 1),
    (row) => (row.chapters[0].output = "{}"),
    (row) => (row.chapters[0].key = "?"),
    (row) => (row.model = "[远程:claude] x"),
    (row) => (row.report = '{"pacingCurve":[{"chapterNo":100,"score":3}]}'),
  ]) {
    const data = structuredClone(f.data);
    mutate(data.books[0].researchTasks[0]);
    assert.throws(() => decode(JSON.stringify(data)));
  }
});

test("最后一轮报告期间暂停，已保存的模型回复恢复时不再请求", async () => {
  const gate = deferred();
  const f = fixture({
    data: library(1),
    answer: async (c) => {
      if (c.task === "全书报告") await gate.promise;
      return reply(c);
    },
  });
  const t = f.start();
  await until(() => f.calls.length === 2);
  f.control(t, "pause");
  gate.resolve();
  await until(() => t.status === "paused");
  assert.equal(t.report, undefined);
  assert.equal(t.cache.length, 1);
  f.control(t, "resume");
  await until(() => t.status === "completed");
  assert.equal(f.calls.length, 2);
  assert.equal(f.ref.runs.length, 2);
});

test("第一章回复写入主稿失败暂停，修复重试复用有效缓存，不重复生成", async () => {
  const f = fixture({
    drain: (rows) =>
      rows.length === 2 ? { primary: "failed", copy: "unchecked" } : undefined,
  });
  const t = f.start();
  await until(() => t.status === "failed");
  assert.equal(t.cache.length, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(f.ref.runs.length, 0);
  assert.match(t.error, /存档/);
  f.control(t, "resume");
  await until(() => t.status === "completed");
  assert.equal(f.calls.length, 4);
  assert.equal(f.ref.runs.length, 4);
});

test("只转发研究进度版本，作者修订书稿和安装蒸馏技能不会获得放行", async () => {
  const gate = deferred();
  const f = fixture({
    data: library(1),
    answer: async (c) => {
      await gate.promise;
      return reply(c);
    },
  });
  const changes = [];
  const stop = f.tasks.onAdvance((from, to, owner, thread) => {
    assert.equal(owner, f.owner);
    assert.equal(thread, "1");
    assert.equal(to, from + 1);
    changes.push([from, to]);
  });
  const task = f.start(distill, "run_distillation");
  await until(() => f.calls.length === 1);
  f.session.edit(() => {
    f.owner.chapters[0].body = "作者亲笔修订";
  });
  gate.resolve();
  await until(() => task.status === "completed");
  assert.deepEqual(changes[0], [0, 1]);
  assert.ok(changes.length >= 2);
  assert.ok(!changes.some(([from]) => from === 1));
  assert.equal(changes.at(-1)[1], f.versions.length - 1);
  assert.equal(f.owner.chapters[0].body, "作者亲笔修订");
  stop();
  const prior = changes.length;
  const t = f.start();
  await until(() => t.status === "completed");
  assert.equal(changes.length, prior);
});

test("蒸馏提示词改变不得继续执行旧确认，也不写入技能", async () => {
  const gate = deferred();
  const f = fixture({
    data: library(1),
    answer: async (c) => {
      await gate.promise;
      return reply(c);
    },
  });
  const t = f.start(distill, "run_distillation");
  await until(() => f.calls.length === 1);
  f.data.promptEdits["distillation.sceneKinds"] = { text: "新的类别" };
  gate.resolve();
  await until(() => t.status === "failed");
  assert.match(t.error, /提示词已变更/);
  assert.throws(() => f.control(t, "resume"), /提示词已变更/);
  assert.equal(f.calls.length, 1);
  assert.equal(f.owner.skills.length, 0);
});

test("切到其他作品后任务仍归原对话，调用记录、存档和分析不会串书", async () => {
  const gate = deferred();
  const f = fixture({
    answer: async (c) => {
      await gate.promise;
      return reply(c);
    },
  });
  const other = { ...book(3), localBookId: 3, name: "另一本书" };
  f.data.books.push(other);
  const task = f.start();
  await until(() => f.calls.length === 1);
  f.session.edit(() => {
    f.data.index = 2;
  });
  gate.resolve();
  await until(() => task.status === "completed");
  for (const call of f.calls)
    assert.deepEqual(call.recordBook, { localBookId: 1, name: "写作工程" });
  assert.equal(other.runs.length, 0);
  assert.equal(other.researchTasks, undefined);
  assert.equal(f.tasks.list(other, "1").length, 0);
  assert.equal(f.data.index, 2);
  assert.equal(f.owner.researchTasks.length, 1);
  assert.throws(() => f.tasks.read(other, "1", { taskId: task.id }), /本会话/);
});
test("同一整书报告不重复列成模拟任务，任务编号与分析材料不进入单书导出或跨库合并", async () => {
  const { exportBookJson } = await import("../src/exchange/bookTransfer.ts");
  const { appendLibrary } = await import("../src/core/identity.ts");
  const f = fixture();
  const t = f.start();
  await until(() => t.status === "completed");
  const { tasks } = f.query({ projectId: "2" });
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].taskId, t.id);
  assert.equal(tasks[0].model, "mock");
  assert.deepEqual(f.query({ taskId: t.id }).chapterNos, [1, 2, 3]);
  assert.doesNotMatch(exportBookJson(f.owner), /research-|第1章回望|港湾回声/);
  const incoming = decode(f.versions.at(-1));
  const merged = initial();
  appendLibrary(merged, incoming);
  assert.ok(merged.books.every((b) => !b.researchTasks));
});

test("只选一章的范围与模型可核查，实际估算随复用而减少；原版技能名自动去除空格", async () => {
  const { estimateResearch } = await import("../src/core/researchPlan.ts");
  const f = fixture();
  const t = f.start({ projectId: "2", chapterIds: ["2"] });
  await until(() => t.status === "completed");
  const info = f.query({ taskId: t.id });
  assert.equal(info.scope, "第 2 章");
  assert.equal(info.model, "mock");
  assert.deepEqual(info.chapterNos, [2]);
  const next = f.plan({ projectId: "2", chapterIds: ["2"] });
  assert.ok(
    estimateResearch(next.task, false).tokens <
      estimateResearch(next.task, true).tokens,
  );
  assert.equal(
    f.plan({ ...distill, skillName: "潮 水" }, "run_distillation").task
      .skillName,
    "潮水",
  );
  assert.equal(
    f.plan(all, "run_distillation").task.skillName,
    "《夜渡》写作方法",
  );
});
