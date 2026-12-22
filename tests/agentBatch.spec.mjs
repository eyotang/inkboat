import assert from "node:assert/strict";
import { test } from "node:test";
import { createAgentBatch } from "../src/state/agentBatch.ts";
import { hasAgentBatch, newAgentBatch } from "../src/core/agentBatch.ts";
import {
  adoptChapter,
  chapterEnd,
  chapterSource,
} from "../src/core/newChapter.ts";
import { draftRef, reviseDraft } from "../src/core/drafts.ts";
import { studyHash } from "../src/exchange/breakdown.ts";
import { book, initial, decode } from "../src/core/library.ts";

const thread = "conversation-1",
  model = "模拟模型",
  goals = ["去港口找到灯塔", "潮水来临前折返"];
const tick = () => new Promise((resolve) => setImmediate(resolve));
const turn = (question, output) => ({
  task: "写作对话",
  model,
  output,
  time: Date.now(),
  inputTokens: 1,
  outputTokens: 2,
  applied: false,
  turn: { thread, question },
});
function fixture(input, options = {}) {
  const data = input ?? initial(),
    owner = data.books[0];
  if (!input)
    owner.runs.push({ ...turn("规划新章", "连写计划"), batchGoals: goals });
  const origin = owner.runs.at(-1);
  const calls = [],
    stops = [],
    advances = [],
    finishes = [],
    saves = [];
  const session = {
    ready: () => true,
    failed: () => !!options.dirty,
    b: () => data.books[data.index],
    data: () => data,
    edit(fn) {
      fn();
      const raw = JSON.stringify(data);
      decode(raw);
      saves.push(raw);
    },
    repo: {
      current: () => saves.length,
      drain: async () =>
        options.save?.(saves.length) ?? { primary: "saved", copy: "saved" },
    },
  };
  const api = createAgentBatch(session, {
    send: (b, thread, id, message, model, valid) => {
      const call = { b, thread, id, message, model, valid };
      calls.push(call);
      return options.send?.(call) ?? true;
    },
    stop: (...args) => stops.push(args),
  });
  api.onFinished((...args) => finishes.push(args));
  api.onAdvance((...args) => advances.push(args));
  const start = (steps = goals) =>
    api.start(owner, thread, model, steps, {
      anchor: origin.time,
      styleSkill: "灯火",
    });
  const t = () => owner.agentBatches?.[0];
  const view = () => api.views(owner, thread)[0];
  const control = (action) => api.control(owner, thread, t().id, action);
  const settle = (run, attempt = calls.at(-1)) =>
    api.settle(owner, thread, run, attempt?.valid);
  const proposal = (
    text = "灯火仍在水面摇曳。",
    question = calls.at(-1).message,
  ) => {
    const end = chapterEnd(owner);
    assert.equal(end.ready, true, end.message);
    const r = turn(question, text);
    r.time = Math.max(Date.now(), ...owner.runs.map((s) => s.time + 1));
    r.turn.newChapter = {
      volume: end.volume,
      volumeId: end.volumeId,
      title: "候选章" + owner.runs.length,
      placement: end.placement,
      continuity: "directory",
      verbatim: false,
      base: studyHash(chapterSource(owner, end, "")),
    };
    owner.runs.unshift(r);
    return r;
  };
  const adopt = async (r) => {
    assert.equal(adoptChapter(owner, r, studyHash, ""), true);
    await api.applied(owner, thread, r);
  };
  return {
    owner,
    t,
    view,
    start,
    control,
    api,
    calls,
    saves,
    stops,
    advances,
    finishes,
    data,
    settle,
    proposal,
    adopt,
    session,
  };
}

test("连写一章一轮，复用空白章和新章候选，改写后采用才推进并且最后只通知一次", async () => {
  const f = fixture();
  const t = await f.start();
  assert.match(t.id, /^batch-/);
  assert.equal(f.calls.length, 1);
  assert.ok(
    f.calls[0].message.includes(goals[0]) &&
      !f.calls[0].message.includes(goals[1]),
  );
  assert.match(f.calls[0].message, /灯火/);
  assert.equal(f.calls[0].model, model);
  assert.equal(f.view().status, "running");
  assert.equal(f.api.eventMessage(f.owner, thread, t.id), null);
  const first = f.proposal();
  await f.settle(first);
  assert.equal(f.calls.length, 1);
  assert.equal(f.view().statusLabel, "等你采用");
  assert.deepEqual(f.view().result, {
    kind: "drafts",
    id: draftRef(f.owner, first).draftId,
    label: "查看待采用候选",
  });
  assert.equal(f.owner.chapters[0].body, "");
  const updated = reviseDraft(f.owner, thread, first, "她望见海边灯火。");
  f.owner.runs[0] = updated;
  await f.api.applied(f.owner, thread, first);
  assert.equal(t.cursor, 0);
  await f.adopt(updated);
  assert.equal(t.cursor, 1);
  assert.equal(f.view().percent, 50);
  assert.equal(f.calls.length, 2);
  assert.equal(f.owner.chapters.length, 1);
  assert.equal(f.owner.chapters[0].body, updated.output);
  assert.ok(f.calls[1].message.includes(goals[1]));
  const second = f.proposal("风浪翻涌，船已归港。");
  await f.settle(second);
  await f.adopt(second);
  await f.api.applied(f.owner, thread, second);
  assert.equal(f.owner.chapters.length, 2);
  assert.equal(t.status, "completed");
  assert.equal(f.view().percent, 100);
  assert.equal(f.finishes.length, 1);
  assert.equal(f.finishes[0][1], t);
  assert.match(f.api.eventMessage(f.owner, thread, t.id), /已采用 2 章/);
  assert.equal(f.api.eventMessage(f.owner, "其他", t.id), null);
  assert.deepEqual(
    t.steps.map((s) => [s.status, s.chapterId]),
    [
      ["done", 1],
      ["done", 2],
    ],
  );
  assert.ok(f.owner.chapters.every((c) => !c.step));
  assert.equal(f.advances.length, f.saves.length);
  assert.ok(
    f.advances.every(
      ([from, to, owner, id]) =>
        to === from + 1 && owner === f.owner && id === thread,
    ),
  );
  await assert.rejects(f.control("cancel"));
});

test("仅基于空白正文的 Revision 能推进，不把旧章节改稿当成新一章", async () => {
  const f = fixture();
  await f.start();
  const c = f.owner.chapters[0];
  c.agentKey = 17;
  const draft = () => ({
    ...turn(f.calls.at(-1).message, "空白章的候选"),
    revision: {
      key: c.agentKey,
      title: c.title,
      base: studyHash(JSON.stringify([c.volume, c.title, c.body])),
    },
  });
  const first = draft();
  f.owner.runs.unshift(first);
  await f.settle(first);
  assert.equal(f.view().result.kind, "drafts");
  first.applied = true;
  c.body = first.output;
  await f.api.applied(f.owner, thread, first);
  assert.equal(f.calls.length, 2);
  const edit = draft();
  edit.time = first.time + 5;
  f.owner.runs.unshift(edit);
  await f.settle(edit);
  assert.equal(f.t().waitingReason, "no_draft");
  assert.equal(f.t().cursor, 1);
  await f.api.skip(f.owner, thread, f.t().id);
  assert.equal(f.t().status, "completed");
  assert.match(
    f.api.eventMessage(f.owner, thread, f.t().id),
    /采用 1 章，跳过 1 章/,
  );
});

test("会话忙只等待可用通知，重复通知不并发发起，不因空回答自动重试", async () => {
  let busy = true;
  const f = fixture(undefined, { send: () => !busy });
  const t = await f.start();
  assert.equal(t.waitingReason, "chat_busy");
  assert.equal(f.calls[0].valid(), false);
  assert.equal(f.calls.length, 1);
  busy = false;
  await Promise.all([
    f.api.retry(f.owner, thread),
    f.api.retry(f.owner, thread),
  ]);
  assert.equal(f.calls.length, 2);
  await f.api.settle(f.owner, thread, undefined, f.calls[0].valid);
  assert.equal(t.status, "running");
  await f.settle(undefined);
  assert.equal(t.waitingReason, "no_draft");
  await f.api.retry(f.owner, thread);
  assert.equal(f.calls.length, 2);
  await f.control("resume");
  assert.equal(f.calls.length, 3);
  const r = f.proposal();
  await f.settle(r);
  await assert.rejects(f.api.skip(f.owner, thread, t.id));
  r.turn.newChapter.declined = true;
  await f.api.applied(f.owner, thread, r);
  assert.equal(t.waitingReason, "no_draft");
});

test("没有候选时只接收明确补写同一目标的手动新章，拒绝迟到的自动回合和无关改稿", async () => {
  const f = fixture(),
    task = await f.start();
  await f.settle(undefined);
  assert.equal(task.waitingReason, "no_draft");
  for (const question of [
    "写一章别的故事",
    "补写连写第 2 章",
    f.calls[0].message,
  ]) {
    const run = f.proposal("独立草稿", question);
    await f.api.settle(f.owner, thread, run);
    assert.equal(task.waitingReason, "no_draft");
    run.turn.newChapter.declined = true;
  }
  const run = f.proposal("灯塔前有一小片斑驳的水迹。", "补写连写第 1 章");
  await f.api.settle(f.owner, thread, run);
  assert.equal(task.waitingReason, "review");
  await f.adopt(run);
  assert.equal(task.cursor, 1);
  assert.equal(f.calls.length, 2);
});

test("目录分支隔离，手动补写不能跨过原连写计划的对话分叉", async () => {
  const f = fixture();
  const session = crypto.randomUUID();
  const base = turn("开篇", "提纲");
  const parent = "1".repeat(24);
  base.pi = { session, id: parent, parent: null };
  f.owner.runs.push(base);
  f.owner.runs[0].pi = { session, id: "2".repeat(24), parent };
  const task = await f.start();
  await f.settle(undefined);
  const run = f.proposal("平行草稿", "补写连写第 1 章");
  run.pi = { session, id: "3".repeat(24), parent };
  await f.api.settle(f.owner, thread, run);
  assert.equal(task.waitingReason, "no_draft");
});

test("脏存档、已移除会话与同编号跨书任务不会再次派发", async () => {
  const opts = { dirty: true };
  const f = fixture(undefined, opts);
  await assert.rejects(f.start(), /保存/);
  opts.dirty = false;
  await f.start();
  await f.control("pause");
  opts.dirty = true;
  await assert.rejects(f.control("resume"), /保存/);
  opts.dirty = false;
  const other = {
    ...book(2),
    localBookId: 2,
    agentBatches: [structuredClone(f.t())],
  };
  f.data.books.push(other);
  f.data.lastBookId = 2;
  await assert.rejects(f.control("resume"), /本会话/);
  f.owner.runs[0].turn.removed = true;
  await f.api.retry(f.owner, thread);
  assert.equal(f.calls.length, 1);
});

test("会话在等待进度落盘期间空闲，不丢重试通知也不抢在落盘前发送", async () => {
  const pending = Promise.withResolvers();
  let busy = true;
  const f = fixture(undefined, {
    save: (n) => (n >= 3 ? pending.promise : undefined),
    send: () => !busy,
  });
  const starting = f.start();
  await tick();
  assert.equal(f.t().waitingReason, "chat_busy");
  busy = false;
  const retry = f.api.retry(f.owner, thread);
  const extra = f.api.retry(f.owner, thread);
  await tick();
  assert.equal(f.calls.length, 1);
  pending.resolve({ primary: "saved", copy: "saved" });
  await Promise.all([starting, retry, extra]);
  assert.equal(f.calls.length, 2);
  assert.equal(f.t().status, "running");
});

test("计划被替换、目标与来源对不上或候选引用了别的作品时拒绝派发", async () => {
  const f = fixture();
  await assert.rejects(f.start(["不属于原计划的目标"]));
  assert.equal(f.calls.length, 0);
  const t = await f.start();
  const r = f.proposal();
  await f.settle(r);
  await f.control("pause");
  const copy = structuredClone(f.data);
  copy.books[0].agentBatches[0].steps[0].draftId = "draft-999-123-new";
  assert.throws(() => decode(JSON.stringify(copy)));
  f.owner.runs.at(-1).batchGoals = ["另一份计划"];
  await assert.rejects(f.control("resume"));
  assert.equal(t.status, "paused");
});

test("同书仅一批，手动队列保留；不接收其他作品、会话、删除会话或其他轮结果", async () => {
  const f = fixture(),
    b = f.owner;
  b.chapters[0].step = {
    key: "",
    title: b.chapters[0].title,
    volume: b.chapters[0].volume,
  };
  await assert.rejects(f.start());
  assert.ok(b.chapters[0].step);
  b.chapters[0].step = null;
  const t = await f.start();
  await assert.rejects(f.start());
  const other = {
    ...book(2),
    localBookId: 2,
    runs: [turn("作答", "另一部作品")],
  };
  f.data.books.push(other);
  f.data.lastBookId = 2;
  assert.deepEqual(f.api.views(other, thread), []);
  await assert.rejects(f.api.control(b, "其他会话", t.id, "cancel"));
  await assert.rejects(f.api.control(other, thread, t.id, "pause"));
  const unrelated = f.proposal("不归这轮", "作者的其他问题");
  await f.api.settle(b, thread, unrelated);
  assert.equal(t.status, "running");
  unrelated.turn.thread = "其他会话";
  await f.settle(unrelated);
  assert.equal(t.status, "running");
  b.runs.at(-1).turn.removed = true;
  assert.equal(f.calls[0].valid(), false);
  assert.deepEqual(f.api.views(b, thread), []);
  await assert.rejects(f.api.control(b, thread, t.id, "resume"));
  assert.equal(f.calls.length, 1);
});

test("暂停时采纳后再继续跳至下一章，取消不会撤销已采用章节", async () => {
  const f = fixture(),
    t = await f.start();
  const r = f.proposal();
  await f.settle(r);
  await f.control("pause");
  await f.adopt(r);
  assert.equal(t.status, "paused");
  assert.equal(f.calls.length, 1);
  await f.control("resume");
  assert.equal(t.cursor, 1);
  assert.equal(f.calls.length, 2);
  await f.control("cancel");
  assert.equal(t.status, "cancelled");
  assert.deepEqual(
    t.steps.map((s) => s.status),
    ["done", "skipped"],
  );
  assert.equal(f.owner.chapters[0].body, r.output);
  assert.equal(hasAgentBatch(f.owner), false);
  assert.equal(f.stops.length, 1);
});

test("关闭被取消时可继续，暂停和永久释放都会使迟到的回执失效", async () => {
  const pending = Promise.withResolvers();
  const f = fixture(undefined, {
    send: () => (f.calls.length === 1 ? pending.promise : true),
  });
  const old = f.start();
  await tick();
  const first = f.calls[0];
  f.api.interrupt(f.owner, "不同会话");
  assert.ok(first.valid());
  f.api.interrupt();
  assert.equal(f.t().status, "paused");
  assert.equal(first.valid(), false);
  await f.control("resume");
  pending.resolve(false);
  await old;
  assert.equal(f.t().status, "running");
  await f.settle(undefined, first);
  assert.equal(f.t().status, "running");
  assert.equal(f.calls.length, 2);
  f.api.dispose();
  f.api.dispose();
  assert.equal(f.calls[1].valid(), false);
  assert.equal(f.stops.length, 2);
  await assert.rejects(f.control("resume"));
});

test("冷启动静止，已存候选可核对恢复，不重复写作或自动请求", async () => {
  const f = fixture(),
    t = await f.start();
  const r = f.proposal();
  const restored = fixture(decode(JSON.stringify(f.data)));
  assert.equal(restored.view().status, "paused");
  await restored.api.retry(restored.owner, thread);
  assert.equal(restored.calls.length, 0);
  await restored.control("resume");
  assert.equal(restored.t().waitingReason, "review");
  assert.equal(restored.t().steps[0].draftId, draftRef(f.owner, r).draftId);
  assert.equal(restored.calls.length, 0);
  const again = fixture(decode(restored.saves.at(-1)));
  assert.equal(again.view().status, "paused");
  await again.control("resume");
  assert.equal(again.t().id, t.id);
  assert.equal(again.calls.length, 0);
  await again.adopt(again.owner.runs[0]);
  assert.equal(again.calls.length, 1);
  assert.ok(again.calls[0].message.includes(goals[1]));
});

test("进度保存失败不发送也不自动收尾，已采纳的正文不因失败重复", async () => {
  let bad = true;
  const f = fixture(undefined, {
    save: () => (bad ? { primary: "saved", copy: "failed" } : undefined),
  });
  const t = await f.start();
  assert.equal(t.status, "failed");
  assert.equal(f.calls.length, 0);
  bad = false;
  await f.control("resume");
  const r = f.proposal();
  await f.settle(r);
  bad = true;
  await f.adopt(r);
  assert.equal(t.status, "failed");
  assert.equal(t.cursor, 1);
  assert.equal(f.calls.length, 1);
  bad = false;
  await f.control("resume");
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls[1].message.includes(goals[1]));
  const next = f.proposal("第二章正文");
  await f.settle(next);
  bad = true;
  await f.adopt(next);
  assert.equal(f.finishes.length, 0);
  assert.match(t.continueSkipped, /保存/);
});

test("首次存盘中途取消、目录抽离和发送异常都不会留下可发出的旧指令", async () => {
  const pending = Promise.withResolvers();
  const f = fixture(undefined, { save: () => pending.promise });
  const running = f.start();
  await tick();
  const cancel = f.control("cancel");
  await tick();
  pending.resolve({ primary: "saved", copy: "saved" });
  await Promise.all([running, cancel]);
  assert.equal(f.calls.length, 0);
  assert.equal(f.t().status, "cancelled");
  const g = fixture(undefined, {
    send: () => {
      throw Error("不外显的内部错误");
    },
  });
  const t = await g.start();
  assert.equal(t.status, "failed");
  assert.doesNotMatch(t.error, /不外显/);
  const h = fixture();
  await h.start();
  h.data.books = [];
  assert.equal(h.calls[0].valid(), false);
});

test("书库拒绝重复或伪造进度、缺失候选、错误 ID 和无效目标", async () => {
  const f = fixture();
  await f.start();
  for (const update of [
    (t) => (t.cursor = 10),
    (t) => (t.id = "bad"),
    (t) => (t.steps[1].status = "writing"),
    (t) => (t.status = "completed"),
    (t) => (t.status = "waiting"),
    (t) => (t.steps[0].status = "done"),
    (t) => (t.steps[0].draftId = "draft-1-123-new"),
    (t) => (t.steps[0].goal = ""),
    (t) => (t.model = "https://example.invalid/secret"),
    (t) => (t.autoContinue = "yes"),
  ]) {
    const data = structuredClone(f.data);
    update(data.books[0].agentBatches[0]);
    assert.throws(
      () => decode(JSON.stringify(data)),
      undefined,
      String(update),
    );
  }
  f.owner.agentBatches.push(structuredClone(f.t()));
  assert.throws(() => decode(JSON.stringify(f.data)));
  for (const values of [
    [],
    Array(21).fill("目标"),
    ["拆\n成两行"],
    ["a".repeat(201)],
  ]) {
    assert.throws(() => newAgentBatch("本书", thread, model, values));
  }
});
