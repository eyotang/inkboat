import test from "node:test";
import assert from "node:assert/strict";
import {
  allowsTask,
  changeAgentControl,
  readAgentControl,
  validateAgentControls,
} from "../src/core/agentControl.ts";

const id = (n, kind = "research") =>
  kind + "-40000000-0000-4000-8000-" + String(n).padStart(12, "0");
const thread = "小说创作";
const a = id(1),
  b = id(2, "batch"),
  c = id(3, "cover");
const task = (id, status = "running", options = {}) => ({
  thread,
  id,
  status,
  autoContinue: true,
  ...options,
});
const held = (id, revision, wasRunning = true) => ({
  id,
  revision,
  wasRunning,
});
const change = (book, action, options) =>
  changeAgentControl(book, thread, action, options);

test("首次读取和活跃会话收到新要求不写入初始状态，独立作品与会话不互相影响", () => {
  const book = {},
    other = {};
  const initial = {
    thread,
    state: "active",
    revision: 0,
    resumeAgent: false,
    heldTasks: [],
  };
  assert.deepEqual(readAgentControl(book, thread), initial);
  assert.deepEqual(change(book, "begin").control, initial);
  assert.deepEqual(book, {});
  const { control } = change(book, "pause", {
    views: [task(a), task(b, "running", { thread: "另一个会话" })],
  });
  assert.deepEqual(control.heldTasks, [held(a, 1)]);
  assert.equal(allowsTask(control, c), false);
  assert.equal(allowsTask(readAgentControl(book, "另一个会话"), a), true);
  assert.equal(allowsTask(readAgentControl(other, thread), a), true);
  changeAgentControl(book, "另一个会话", "end", {
    views: [task(b, "running", { thread: "另一个会话" })],
  });
  assert.equal(book.agentControls.length, 2);
  assert.equal(readAgentControl(book, thread), control);
});

test("暂停收拢运行、等待、正在暂停、尚未自动收尾的任务，排除已经收尾及手动暂停", () => {
  const book = {};
  const summary = id(4);
  const { control } = change(book, "pause", {
    resumeAgent: true,
    views: [
      task(a),
      task(a),
      task(b, "waiting"),
      task(c, "pausing"),
      task(summary, "completed", { continueSkipped: "正在编辑" }),
      task(id(5), "completed", { continuedAt: 100 }),
      task(id(6), "completed", { autoContinue: false }),
      task(id(7), "paused"),
      task(id(8), "cancelled"),
      task(id(9), "failed"),
    ],
  });
  assert.deepEqual(control.heldTasks, [
    held(a, 1),
    held(b, 1),
    held(c, 1),
    held(summary, 1, false),
  ]);
  const snapshot = JSON.parse(JSON.stringify(book));
  validateAgentControls(snapshot.agentControls);
  const result = change(snapshot, "resume", { revision: control.revision });
  assert.deepEqual(result.releasedTasks, control.heldTasks);
  assert.equal(result.resumeAgent, true);
  assert.deepEqual(result.control, {
    thread,
    state: "active",
    revision: 2,
    heldTasks: [],
    resumeAgent: false,
  });
  assert.ok(allowsTask(result.control, summary));
});

test("新要求不复活旧任务，再次暂停和继续仅处理本次任务", () => {
  const book = {};
  change(book, "pause", { views: [task(a)], resumeAgent: true });
  const next = change(book, "begin");
  assert.deepEqual(next.releasedTasks, []);
  assert.equal(next.control.revision, 2);
  assert.equal(next.control.resumeAgent, false);
  assert.equal(allowsTask(next.control, a), false);
  assert.equal(allowsTask(next.control, b), true);
  const first = change(book, "pause", {
    views: [task(a), task(b)],
    resumeAgent: true,
  });
  const second = change(book, "pause", {
    views: [task(c, "completed")],
    resumeAgent: false,
  });
  assert.deepEqual(first.control.heldTasks, [held(a, 1), held(b, 3)]);
  assert.deepEqual(second.control.heldTasks, [
    held(a, 1),
    held(b, 4),
    held(c, 4, false),
  ]);
  assert.ok(second.control.resumeAgent);
  const resumed = change(book, "resume", { revision: 4 });
  assert.deepEqual(resumed.releasedTasks, [held(b, 4), held(c, 4, false)]);
  assert.deepEqual(resumed.control.heldTasks, [held(a, 1)]);
  assert.ok(resumed.resumeAgent);
  const released = change(book, "release_task", { taskId: a, revision: 5 });
  assert.deepEqual(released.releasedTasks, [held(a, 1)]);
  assert.equal(released.control.revision, 5);
  assert.equal(allowsTask(released.control, a), true);
});

test("结束不能由暂停或继续复活，显式释放一项只解锁目标", () => {
  const book = {};
  const first = change(book, "pause", { views: [task(a), task(b, "waiting")] });
  const repeated = change(book, "pause", { resumeAgent: true });
  assert.equal(first.control.resumeAgent, false);
  assert.equal(repeated.control.resumeAgent, false);
  change(book, "end", { views: [task(c, "completed")] });
  const later = change(book, "pause", {
    resumeAgent: true,
    views: [task(id(4))],
  });
  assert.equal(later.control.state, "ended");
  assert.equal(later.control.revision, 4);
  assert.deepEqual(later.control.heldTasks, [
    held(a, 2),
    held(b, 2),
    held(c, 3, false),
  ]);
  assert.throws(() => change(book, "resume", { revision: 4 }), /已结束/);
  const release = change(book, "release_task", { revision: 4, taskId: b });
  assert.equal(release.control.revision, 5);
  assert.equal(release.control.state, "active");
  assert.equal(release.resumeAgent, false);
  assert.deepEqual(release.releasedTasks, [held(b, 2)]);
  assert.deepEqual(release.control.heldTasks, [held(a, 2), held(c, 3, false)]);
  assert.equal(allowsTask(release.control, a), false);
  assert.equal(allowsTask(release.control, b), true);
  const repeatedRelease = change(book, "release_task", { taskId: b });
  assert.deepEqual(repeatedRelease.releasedTasks, []);
  assert.equal(repeatedRelease.control.revision, 5);
});

test("恢复阶段必须使用最新版本，旧界面、无效操作和版本溢出都不修改已有记录", () => {
  const book = {};
  change(book, "pause", { views: [task(a)] });
  change(book, "pause", { views: [task(b)] });
  const old = JSON.stringify(book);
  assert.throws(() => change(book, "resume"), /暂停状态已改变/);
  for (const action of ["begin", "pause", "end", "resume", "release_task"])
    assert.throws(
      () => change(book, action, { revision: 1, taskId: a }),
      /状态已改变/,
    );
  assert.throws(() => change(book, "release_task"), /任务/);
  assert.throws(
    () => change(book, "pause", { views: [task("unknown")] }),
    /任务/,
  );
  assert.throws(() => change(book, "reopen"), /未知/);
  assert.throws(() => changeAgentControl(book, " ", "begin"), /会话/);
  assert.equal(JSON.stringify(book), old);
  book.agentControls[0].revision = Number.MAX_SAFE_INTEGER;
  const before = structuredClone(book);
  for (const action of ["begin", "pause", "end", "resume", "release_task"])
    assert.throws(
      () =>
        change(book, action, { revision: Number.MAX_SAFE_INTEGER, taskId: a }),
      /版本超限/,
    );
  assert.deepEqual(book, before);
});

test("持久化校验拒绝串会话、重复持有、超前版本和不能恢复的非法状态", () => {
  const { control } = change({}, "pause", { views: [task(a)] });
  const base = control.heldTasks[0];
  validateAgentControls();
  validateAgentControls([]);
  validateAgentControls([control]);
  for (const invalid of [
    null,
    {},
    [null],
    [control, control],
    [control, { ...control, thread: "分支" }],
    ...[
      { thread: "" },
      { thread: "坏\n号" },
      { revision: -1 },
      { revision: 0 },
      { revision: Infinity },
      { revision: 1.5 },
      { resumeAgent: "true" },
      { state: "unknown" },
      { state: "active" },
      { state: "ended", resumeAgent: true },
      { heldTasks: null },
      { heldTasks: [base, base] },
      { heldTasks: [null] },
      ...[
        { revision: 0 },
        { revision: 2 },
        { revision: 0.5 },
        { wasRunning: 0 },
        { id: "bad" },
      ].map((patch) => ({ heldTasks: [{ ...base, ...patch }] })),
    ].map((patch) => [{ ...control, ...patch }]),
  ])
    assert.throws(() => validateAgentControls(invalid), /会话/);
});
