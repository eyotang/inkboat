import type { Session } from "./session.ts";
import type { AgentTaskAction, AgentTaskView } from "../core/agentTasks.ts";
import {
  batchEventMessage,
  batchStepMessage,
  batchView,
  hasAgentBatch,
  newAgentBatch,
  type AgentBatch,
  type BatchOptions,
} from "../core/agentBatch.ts";
import type { Run } from "../core/writing.ts";
import {
  batchCandidate,
  interruptedBatchRun,
  linkedBatchRun,
  supplementalDraft,
} from "./agentBatchDraft.ts";

type Book = ReturnType<Session["b"]>;
type Valid = () => boolean;
type Advance = (from: number, to: number, owner: Book, thread: string) => void;
type Finished = (owner: Book, task: AgentBatch) => void;
export type AgentBatchHooks = {
  send(
    owner: Book,
    thread: string,
    id: string,
    message: string,
    model: string,
    valid: Valid,
  ): boolean | Promise<boolean>;
  stop?(owner: Book, thread: string, id: string): void;
};
type Attempt = {
  owner: Book;
  message: string;
  valid: Valid;
  sent: boolean;
  prior: Set<Run>;
};
const live = (t: AgentBatch) =>
  t.status === "running" || t.status === "waiting";
const stopped = "上次执行已中断，点击继续后从当前这一章接着";
const saveFailed = "连写进度未能保存，请检查书库后再继续";
const missing = "只能操作本书本会话的连写任务";
const conflict = "本书已有写作任务，请先完成或停止当前任务";

export function createAgentBatch(session: Session, hooks: AgentBatchHooks) {
  const { data, edit, repo, ready, failed } = session;
  const advances = new Set<Advance>(),
    finished = new Set<Finished>();
  const attempts = new Map<AgentBatch, Attempt>();
  const active = new WeakSet<AgentBatch>(),
    retryable = new WeakSet<AgentBatch>();
  const revisions = new WeakMap<AgentBatch, number>();
  let disposed = false;
  function onAdvance(listener: Advance) {
    advances.add(listener);
    return () => {
      advances.delete(listener);
    };
  }
  function onFinished(listener: Finished) {
    finished.add(listener);
    return () => {
      finished.delete(listener);
    };
  }
  const attached = (b: Book, t?: AgentBatch) =>
    !disposed &&
    ready() &&
    data().books.includes(b) &&
    (!t || !!b.agentBatches?.includes(t));
  function ownsThread(b: Book, thread: string, task?: AgentBatch) {
    const rows = b.runs.filter(
      (run) => run.turn?.thread === thread && !run.turn.removed,
    );
    if (task?.anchor === undefined) return rows.length > 0;
    const plans = rows.filter(
      (run) => run.time === task.anchor && run.batchGoals,
    );
    return (
      plans.length === 1 &&
      plans[0].model === task.model &&
      plans[0].batchGoals!.length === task.steps.length &&
      task.steps.every(
        (step, index) => step.goal === plans[0].batchGoals![index].trim(),
      )
    );
  }
  const authorized = (b: Book, t: AgentBatch) =>
    attached(b, t) &&
    ownsThread(b, t.thread, t) &&
    !data().books.some(
      (other) =>
        other !== b && other.agentBatches?.some((item) => item.id === t.id),
    );
  function scope(b: Book, thread: string) {
    return attached(b) && ownsThread(b, thread)
      ? (b.agentBatches ?? []).filter((t) => t.thread === thread)
      : [];
  }
  function find(b: Book, thread: string, id: string) {
    const task = scope(b, thread).find((t) => t.id === id);
    if (!task) throw Error(missing);
    return task;
  }
  // Reading imported or restarted work must never start a model request.
  const view = (t: AgentBatch) =>
    live(t) && !active.has(t)
      ? batchView({
          ...t,
          status: "paused",
          waitingReason: undefined,
          error: stopped,
        })
      : batchView(t);
  const views = (owner: Book, thread: string): AgentTaskView[] =>
    scope(owner, thread).map((t) => {
      const row = view(t);
      if (row.result) {
        const run = linkedBatchRun(owner, t);
        if (
          !run ||
          run.applied ||
          run.revision?.declined ||
          run.turn?.newChapter?.declined
        )
          row.result = null;
      }
      return row;
    });
  function eventMessage(b: Book, thread: string, id: string) {
    const t = scope(b, thread).find((t) => t.id === id);
    return t ? batchEventMessage(t) : null;
  }
  function commit(b: Book, t: AgentBatch, change: () => void) {
    const version = (revisions.get(t) ?? 0) + 1;
    revisions.set(t, version);
    const from = repo.current();
    edit(() => {
      change();
      t.updatedAt = Date.now();
    });
    const to = repo.current();
    if (to === from + 1)
      for (const notify of advances) notify(from, to, b, t.thread);
    return version;
  }
  function invalidate(t: AgentBatch, stop = false) {
    const attempt = attempts.get(t);
    attempts.delete(t);
    retryable.delete(t);
    if (stop && attempt?.sent) hooks.stop?.(attempt.owner, t.thread, t.id);
  }
  function pause(b: Book, t: AgentBatch, interrupted = false) {
    active.delete(t);
    invalidate(t, true);
    return commit(b, t, () => {
      const step = t.steps[t.cursor];
      if (step.status === "writing") step.status = "pending";
      t.status = "paused";
      delete t.waitingReason;
      if (interrupted) t.error = stopped;
      else delete t.error;
    });
  }
  function fail(b: Book, t: AgentBatch, error: string) {
    if (!attached(b, t) || !live(t)) return;
    active.delete(t);
    invalidate(t, true);
    commit(b, t, () => {
      const step = t.steps[t.cursor];
      if (step.status === "writing") step.status = "pending";
      t.status = "failed";
      delete t.waitingReason;
      t.error = error;
    });
  }
  async function saved(b: Book, t: AgentBatch, version: number) {
    let ok = false;
    try {
      const outcome = await repo.drain();
      ok =
        outcome.primary === "saved" && outcome.copy !== "failed" && !failed();
    } catch {
      /* A failed checkpoint must not dispatch a new turn. */
    }
    if (revisions.get(t) !== version) return false;
    if (!authorized(b, t)) {
      active.delete(t);
      invalidate(t, true);
      return false;
    }
    if (!ok) {
      if (live(t)) fail(b, t, saveFailed);
      else if (t.status === "completed")
        commit(b, t, () => {
          t.continueSkipped = saveFailed;
        });
      return false;
    }
    return true;
  }
  async function wait(
    b: Book,
    t: AgentBatch,
    reason: "review" | "chat_busy" | "no_draft",
    draftId?: string,
  ) {
    invalidate(t);
    const version = commit(b, t, () => {
      const step = t.steps[t.cursor];
      step.status = reason === "review" ? "review" : "pending";
      step.draftId = draftId;
      t.status = "waiting";
      t.waitingReason = reason;
      delete t.error;
    });
    // Arm only after the synchronous edit listeners have returned. An idle
    // transition during the pending disk write must not be missed. Dispatch
    // still awaits its own durable checkpoint before handing off to the model.
    if (reason === "chat_busy") retryable.add(t);
    await saved(b, t, version);
  }
  async function dispatch(b: Book, t: AgentBatch) {
    if (!attached(b, t) || !active.has(t) || !live(t) || attempts.has(t))
      return;
    const message = batchStepMessage(t);
    const step = t.steps[t.cursor];
    if (!message || step.status !== "pending") return;
    retryable.delete(t);
    const valid = () =>
      authorized(b, t) &&
      attempts.get(t) === attempt &&
      t.status === "running" &&
      t.steps[t.cursor] === step &&
      step.status === "writing" &&
      !failed();
    const attempt: Attempt = {
      owner: b,
      message,
      valid,
      sent: false,
      prior: new Set(b.runs),
    };
    attempts.set(t, attempt);
    const version = commit(b, t, () => {
      t.status = "running";
      delete t.waitingReason;
      delete t.error;
      step.status = "writing";
      step.startedAt = Date.now();
    });
    if (!(await saved(b, t, version)) || !valid()) return;
    try {
      attempt.sent = true;
      const sent = await hooks.send(b, t.thread, t.id, message, t.model, valid);
      if (valid() && !sent) await wait(b, t, "chat_busy");
    } catch (error) {
      if (attempts.get(t) === attempt) {
        const reason =
          error instanceof Error &&
          [
            "写作对话模型已变更，请恢复发起任务时的模型",
            "请使用支持 Pi 的版本继续这次任务",
            "请先恢复连写时选择的技能",
          ].includes(error.message)
            ? error.message
            : "本章未能发起，请检查模型和会话后继续";
        fail(b, t, reason);
      }
    }
  }
  async function start(
    b: Book,
    thread: string,
    model: string,
    goals: string[],
    options?: BatchOptions,
  ) {
    if (!attached(b) || failed()) throw Error(saveFailed);
    if (
      hasAgentBatch(b) ||
      b.chapters.some((c) => c.step) ||
      (b.workflow && !["succeeded", "canceled"].includes(b.workflow.status))
    )
      throw Error(conflict);
    const task = newAgentBatch(b.name, thread, model, goals, options);
    if (!ownsThread(b, thread, task)) throw Error(missing);
    active.add(task);
    commit(b, task, () => {
      (b.agentBatches ??= []).push(task);
    });
    await dispatch(b, task);
    return task;
  }
  async function advance(
    b: Book,
    t: AgentBatch,
    applied?: { draftId: string; chapterId: number },
  ) {
    invalidate(t);
    const version = commit(b, t, () => {
      const step = t.steps[t.cursor];
      step.status = applied ? "done" : "skipped";
      if (applied) Object.assign(step, applied);
      step.finishedAt = Date.now();
      delete t.waitingReason;
      delete t.error;
      if (t.cursor + 1 === t.steps.length) t.status = "completed";
      else {
        t.cursor++;
        t.status = "running";
      }
    });
    if (!(await saved(b, t, version))) return;
    if (t.status === "completed") {
      active.delete(t);
      for (const notify of finished) notify(b, t);
    } else await dispatch(b, t);
  }
  async function reconcile(b: Book, t: AgentBatch, run?: Run) {
    const result = run && batchCandidate(b, t, run);
    if (run?.applied) {
      if (!result?.chapterId)
        return fail(
          b,
          t,
          "候选已经采用，无法核对对应章节。请检查目录，避免重复写入。",
        );
      return advance(b, t, {
        draftId: result.draftId,
        chapterId: result.chapterId,
      });
    }
    if (result) return wait(b, t, "review", result.draftId);
    return wait(b, t, "no_draft");
  }
  async function settle(b: Book, thread: string, run?: Run, valid?: Valid) {
    const t = scope(b, thread).find((t) => active.has(t) && live(t));
    if (!t || !authorized(b, t)) return;
    if (run && !valid && !failed() && supplementalDraft(b, t, run))
      return reconcile(b, t, run);
    const attempt = attempts.get(t);
    if (!attempt?.sent || (valid && attempt.valid !== valid)) return;
    if (failed()) return fail(b, t, saveFailed);
    if (!attempt.valid()) return;
    if (
      run &&
      (!b.runs.includes(run) ||
        run.turn?.thread !== thread ||
        run.turn.removed ||
        attempt.prior.has(run))
    )
      return;
    if (
      !valid &&
      (!run ||
        (run.turn?.draftEdit?.initialQuestion ?? run.turn?.question) !==
          attempt.message)
    )
      return;
    invalidate(t);
    await reconcile(b, t, run);
  }
  async function applied(b: Book, thread: string, run: Run) {
    const t = scope(b, thread).find(
      (t) => active.has(t) && t.waitingReason === "review",
    );
    if (!t || !authorized(b, t) || linkedBatchRun(b, t) !== run) return;
    if (
      !run.applied &&
      !run.revision?.declined &&
      !run.turn?.newChapter?.declined
    )
      return;
    await reconcile(b, t, run);
  }
  async function control(
    b: Book,
    thread: string,
    id: string,
    action: AgentTaskAction,
  ) {
    const t = find(b, thread, id);
    if (
      !["pause", "cancel", "resume"].includes(action) ||
      !view(t).actions[action]
    )
      throw Error("当前连写进度不支持此操作");
    const step = t.steps[t.cursor];
    if (action === "resume") {
      if (failed()) throw Error(saveFailed);
      if (!authorized(b, t)) throw Error(missing);
      const prior = linkedBatchRun(b, t) ?? interruptedBatchRun(b, t);
      active.add(t);
      commit(b, t, () => {
        t.status = step.status === "review" ? "waiting" : "running";
        if (step.status === "review") t.waitingReason = "review";
        else {
          delete t.waitingReason;
          step.status = "pending";
        }
        delete t.error;
      });
      if (prior || step.status === "review") await reconcile(b, t, prior);
      else await dispatch(b, t);
    } else if (action === "pause") {
      await saved(b, t, pause(b, t));
    } else {
      active.delete(t);
      invalidate(t, true);
      const version = commit(b, t, () => {
        delete t.waitingReason;
        delete t.error;
        t.status = "cancelled";
        for (const s of t.steps) if (s.status !== "done") s.status = "skipped";
      });
      await saved(b, t, version);
    }
    return view(t);
  }
  async function skip(b: Book, thread: string, id: string) {
    const t = find(b, thread, id);
    if (
      !active.has(t) ||
      !authorized(b, t) ||
      t.waitingReason !== "no_draft" ||
      failed()
    )
      throw Error("只能跳过本轮没有保存候选的章节");
    await advance(b, t);
  }
  async function retry(b: Book, thread: string) {
    const t = scope(b, thread).find(
      (t) =>
        active.has(t) && retryable.has(t) && t.waitingReason === "chat_busy",
    );
    if (t && authorized(b, t) && !failed()) await dispatch(b, t);
  }
  function interrupt(owner?: Book, thread?: string) {
    if (disposed || !ready()) return;
    for (const b of owner ? [owner] : data().books) {
      if (!attached(b)) continue;
      for (const t of b.agentBatches ?? []) {
        if (thread !== undefined && t.thread !== thread) continue;
        if (active.has(t) && live(t)) pause(b, t, true);
      }
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const task of attempts.keys()) invalidate(task, true);
    advances.clear();
    finished.clear();
  }
  return {
    start,
    views,
    control,
    skip,
    retry,
    settle,
    applied,
    eventMessage,
    interrupt,
    dispose,
    onAdvance,
    onFinished,
  };
}
export type AgentBatches = ReturnType<typeof createAgentBatch>;
