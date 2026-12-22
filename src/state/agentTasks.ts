import {
  changeAgentControl,
  readAgentControl,
  allowsTask,
} from "../core/agentControl";
import { agentEvent, type AgentEvent } from "../core/agentTasks";
import { cleanup, signal } from "nsh";
import type {
  AgentTaskAction,
  AgentTaskView,
  AgentTaskMeta,
} from "../core/agentTasks";
import { researchView, researchEventMessage } from "../core/agentResearchView";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import type { ResearchTasks } from "./researchTasks";
import type { AgentCovers } from "./agentCovers";
import type { createAgentBatch } from "./agentBatch";

type Book = ReturnType<Session["b"]>;
type Batch = ReturnType<typeof createAgentBatch>;
type Task = AgentTaskMeta & { status: string };
export type TaskControl = { view: AgentTaskView; action: AgentTaskAction };
export type PlatformTurn = {
  kind: "chapter" | "completed";
  event: AgentEvent;
  id: string;
  pi: boolean;
  model: string;
  text: string;
  style?: string;
  valid: () => boolean;
  recorded?: () => void;
  interrupted?: () => void;
};
type Advance = (from: number, to: number, owner: Book, thread: string) => void;
const rows = (owner: Book) => [
  ...(owner.researchTasks ?? []),
  ...(owner.agentBatches ?? []),
  ...(owner.agentCovers ?? []),
];
const stale = "请指定本会话的任务编号";
const unavailable = "当前对话正忙或有尚未发送的输入";

// One dispatcher for the four Pi providers. Only a live completion event or
// a user action may send a prompt. Reading a snapshot never schedules a turn.
export function createAgentTasks(
  session: Session,
  threadId: () => string,
  research: ResearchTasks,
  batch: Batch,
  covers: AgentCovers,
  dispatch: (owner: Book, thread: string, event: PlatformTurn) => boolean,
  onPath: (run: Run) => boolean,
) {
  const { b, ready, failed, data, repo, edit } = session;
  const mounted = signal(0),
    message = signal("");
  const listeners = new Set<Advance>();
  const pending = new Set<Task>();
  function mount() {
    mounted.set(mounted() + 1);
    return () => {
      mounted.set(Math.max(0, mounted() - 1));
    };
  }
  const current = (owner: Book, thread: string) =>
    ready() &&
    b() === owner &&
    thread === threadId() &&
    owner.runs.some((r) => r.turn?.thread === thread && !r.turn.removed);
  function views(owner: Book, thread: string): AgentTaskView[] {
    if (!current(owner, thread)) return [];
    return [
      ...research.list(owner, thread).map(researchView),
      ...batch.views(owner, thread),
      ...covers.views(owner, thread),
    ].sort((a, b) => b.created - a.created);
  }
  function find(owner: Book, thread: string, id: string) {
    const view = views(owner, thread).find((v) => v.id === id);
    const tasks = rows(owner).filter((t) => t.id === id);
    if (
      !view ||
      tasks.length !== 1 ||
      tasks[0].thread !== thread ||
      data().books.some(
        (book) => book !== owner && rows(book).some((t) => t.id === id),
      )
    )
      throw Error(stale);
    if (failed()) throw Error("请先重试保存，再操作任务");
    return { view, task: tasks[0] };
  }
  function prepare(
    owner: Book,
    thread: string,
    id: string,
    action: AgentTaskAction,
  ): TaskControl {
    const { view } = find(owner, thread, id);
    if (
      !["pause", "resume", "cancel"].includes(action) ||
      !view.actions[action]
    )
      throw Error("当前任务不支持该操作，请重新核对");
    return { view, action };
  }
  async function control(
    owner: Book,
    thread: string,
    id: string,
    action: AgentTaskAction,
  ): Promise<AgentTaskView> {
    message.set("");
    const { view } = prepare(owner, thread, id, action);
    if (action === "resume") releaseTask(owner, thread, id);
    if (view.kind === "cover") return covers.control(owner, thread, id, action);
    if (view.kind === "batch") return batch.control(owner, thread, id, action);
    const review = research.prepare(owner, thread, "", "control_task", {
      taskId: id,
      action,
    });
    research.accept(review);
    return researchView(review.task);
  }
  function advance(from: number, to: number, owner: Book, thread: string) {
    for (const fn of listeners) fn(from, to, owner, thread);
  }
  function onAdvance(fn: Advance) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }
  const phase = (owner: Book, thread: string) =>
    readAgentControl(owner, thread);
  function transition(
    owner: Book,
    thread: string,
    action: Parameters<typeof changeAgentControl>[2],
    options: Parameters<typeof changeAgentControl>[3] = {},
  ) {
    if (!current(owner, thread) || failed()) throw Error(stale);
    const before = repo.current();
    let updated!: ReturnType<typeof changeAgentControl>;
    edit(() => {
      updated = changeAgentControl(owner, thread, action, options);
    });
    if (repo.current() === before + 1)
      advance(before, repo.current(), owner, thread);
    return updated;
  }
  function releaseTask(owner: Book, thread: string, id: string) {
    if (allowsTask(phase(owner, thread), id)) return;
    find(owner, thread, id);
    transition(owner, thread, "release_task", { taskId: id });
  }
  function begin(owner: Book, thread: string) {
    if (phase(owner, thread).state !== "active")
      transition(owner, thread, "begin");
  }
  function failure(e: unknown) {
    message.set(e instanceof Error ? e.message : "任务状态已改变，请重新核对");
  }
  function hold(
    owner: Book,
    thread: string,
    action: "pause" | "end",
    resumeAgent = false,
  ) {
    if (!current(owner, thread) || failed()) return;
    const now = views(owner, thread);
    const { control: state } = transition(owner, thread, action, {
      views: now,
      resumeAgent,
    });
    for (const t of state.heldTasks)
      if (
        t.revision === state.revision &&
        now.find((item) => item.id === t.id)?.actions.pause
      )
        void control(owner, thread, t.id, "pause").catch(failure);
  }
  async function resumeWork(owner: Book, thread: string, revision: number) {
    const {
      control: state,
      releasedTasks,
      resumeAgent,
    } = transition(owner, thread, "resume", { revision });
    const valid = () =>
      current(owner, thread) && phase(owner, thread) === state && !failed();
    const released = new Set(
      releasedTasks.filter((t) => t.wasRunning).map((t) => t.id),
    );
    let writing = false;
    for (const task of views(owner, thread)) {
      if (!valid()) return;
      if (!released.has(task.id) || task.status !== "paused") continue;
      if (task.kind === "batch") writing = true;
      try {
        await control(owner, thread, task.id, "resume");
      } catch (e) {
        failure(e);
      }
    }
    if (!valid()) return;
    if (resumeAgent && !writing) return true;
    for (const record of releasedTasks) {
      const item = rows(owner).find(
        (t) => t.id === record.id && t.thread === thread,
      );
      if (item?.status === "completed") continueTask(owner, item);
    }
  }
  function mark(owner: Book, t: Task, change: () => void) {
    if (
      !ready() ||
      failed() ||
      !data().books.includes(owner) ||
      !rows(owner).some((row) => row === t)
    )
      return;
    const before = repo.current();
    edit(change);
    if (repo.current() === before + 1)
      advance(before, repo.current(), owner, t.thread);
  }
  function setAutoContinue(
    owner: Book,
    thread: string,
    id: string,
    enabled: boolean,
  ) {
    const { view, task } = find(owner, thread, id);
    if (!view.actions.autoContinue || typeof enabled !== "boolean")
      throw Error("任务已经结束");
    mark(owner, task, () => {
      task.autoContinue = enabled;
    });
  }
  const origin = (owner: Book, t: Task) =>
    owner.runs.find(
      (r) =>
        r.turn?.thread === t.thread &&
        !r.turn.removed &&
        (r.agentTaskId === t.id ||
          ("anchor" in t && t.anchor === r.time && r.batchGoals)),
    );
  function reason(owner: Book, t: Task, originRun?: Run) {
    if (!mounted() || !current(owner, t.thread))
      return "发起任务的对话没有打开";
    if (!allowsTask(phase(owner, t.thread), t.id))
      return "当前阶段已暂停或结束，等待作者明确继续";
    if (!originRun || !onPath(originRun)) return "发起任务的对话分支没有打开";
    return "";
  }
  function send(
    owner: Book,
    thread: string,
    id: string,
    text: string,
    model: string,
    valid: () => boolean,
  ) {
    const task = owner.agentBatches?.find(
      (t) => t.id === id && t.thread === thread,
    );
    if (!task || !valid()) return false;
    const run = origin(owner, task);
    if (reason(owner, task, run)) return false;
    return dispatch(owner, thread, {
      kind: "chapter",
      event: agentEvent("batch_chapter", id, task.bookTitle, task.scope),
      id,
      model,
      text,
      valid,
      style: task.styleSkill,
      pi: run!.agentMode === "pi",
    });
  }
  function continueTask(owner: Book, t: Task, manual = false) {
    if (
      t.status !== "completed" ||
      t.continuedAt ||
      pending.has(t) ||
      (!manual && t.autoContinue === false)
    )
      return;
    function skipped(reason: string) {
      pending.delete(t);
      if (!t.continuedAt && t.continueSkipped !== reason)
        mark(owner, t, () => {
          t.continueSkipped = reason.slice(0, 500);
        });
      if (manual) message.set(reason);
    }
    try {
      const run = origin(owner, t);
      const blocked = reason(owner, t, run);
      if (blocked || !run) return skipped(blocked || stale);
      const { task, view } = find(owner, t.thread, t.id);
      if (task !== t) return;
      const text =
        view.kind === "batch"
          ? batch.eventMessage(owner, t.thread, t.id)
          : view.kind === "cover"
            ? covers.eventMessage(owner, t.thread, t.id)
            : "kind" in task
              ? researchEventMessage(task)
              : null;
      if (!text) return;
      pending.add(t);
      const valid = () =>
        pending.has(t) &&
        !t.continuedAt &&
        allowsTask(phase(owner, t.thread), t.id) &&
        current(owner, t.thread) &&
        onPath(run) &&
        rows(owner).some((row) => row === t && row.status === "completed");
      const sent = dispatch(owner, t.thread, {
        kind: "completed",
        event: agentEvent(
          `${view.kind}_completed`,
          t.id,
          view.title,
          view.kind === "cover" ? "" : view.scope,
        ),
        id: t.id,
        text,
        valid,
        model: run.model,
        pi: run.agentMode === "pi",
        recorded: () => {
          pending.delete(t);
          t.continuedAt = Date.now();
          delete t.continueSkipped;
        },
        interrupted: () => skipped("对话中断，可手动继续"),
      });
      if (!sent) skipped(unavailable);
    } catch (e) {
      skipped(e instanceof Error ? e.message : "未能继续对话");
    }
  }
  function continueNow(owner: Book, thread: string, id: string) {
    message.set("");
    const { task, view } = find(owner, thread, id);
    if (!view.actions.continueNow) return;
    releaseTask(owner, thread, id);
    continueTask(owner, task, true);
  }
  function finished(owner: Book, t: Task) {
    if (t.status === "completed") continueTask(owner, t);
  }
  for (const provider of [batch, covers, research]) {
    cleanup(provider.onAdvance(advance));
    cleanup(provider.onFinished(finished));
  }
  function interrupt() {
    batch.interrupt();
    covers.dispose();
    research.interrupt();
  }
  cleanup(() => {
    pending.clear();
    batch.dispose();
    covers.dispose();
    listeners.clear();
  });
  return {
    views,
    phase,
    hold,
    resumeWork,
    begin,
    releaseTask,
    prepare,
    control,
    send,
    setAutoContinue,
    continueNow,
    onAdvance,
    interrupt,
    mount,
    mounted,
    message,
  };
}
export type AgentTasks = ReturnType<typeof createAgentTasks>;
