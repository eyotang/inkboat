import {
  validateAgentMeta,
  type AgentTaskMeta,
  type AgentTaskView,
} from "./agentTasks.ts";
import { validModel } from "./modelProfiles.ts";
import { batchGoals, goalText } from "./queue.ts";

export type BatchStep = {
  index: number;
  goal: string;
  status: "pending" | "writing" | "review" | "done" | "skipped";
  draftId?: string;
  chapterId?: number;
  startedAt?: number;
  finishedAt?: number;
};
export type AgentBatch = AgentTaskMeta & {
  bookTitle: string;
  scope: string;
  model: string;
  styleSkill?: string;
  callId?: string;
  anchor?: number;
  updatedAt: number;
  steps: BatchStep[];
  cursor: number;
  status:
    | "running"
    | "waiting"
    | "paused"
    | "failed"
    | "cancelled"
    | "completed";
  waitingReason?: "review" | "chat_busy" | "no_draft";
  error?: string;
};
export type BatchOptions = Partial<
  Pick<
    AgentBatch,
    "scope" | "styleSkill" | "callId" | "anchor" | "autoContinue"
  >
>;
type Owner = { agentBatches?: AgentBatch[]; localBookId?: number };
const positive = (n: number | undefined) =>
  n !== undefined && Number.isSafeInteger(n) && n > 0;
const text = (s: string, max: number) =>
  typeof s === "string" && !!s.trim() && s.length <= max && !s.includes("\0");
const finished = (task: AgentBatch) =>
  task.status === "cancelled" || task.status === "completed";
export const hasAgentBatch = (owner: Owner) =>
  !!owner.agentBatches?.some((t) => !finished(t));

function check(test: unknown): asserts test {
  if (!test) throw Error("连写任务或章节进度无效");
}
function validateTask(t: AgentBatch) {
  validateAgentMeta(t);
  check(
    t.id.startsWith("batch-") &&
      text(t.bookTitle, 10000) &&
      text(t.scope, 500) &&
      text(t.model, 500) &&
      validModel(t.model) &&
      positive(t.updatedAt) &&
      (t.anchor === undefined ||
        (Number.isSafeInteger(t.anchor) && t.anchor >= 0)) &&
      (t.callId === undefined || text(t.callId, 500)) &&
      (t.styleSkill === undefined ||
        (text(t.styleSkill, 120) && !/[\r\n]/.test(t.styleSkill))) &&
      (t.error === undefined || text(t.error, 500)) &&
      [
        "running",
        "waiting",
        "paused",
        "failed",
        "cancelled",
        "completed",
      ].includes(t.status) &&
      (t.status === "waiting"
        ? ["review", "chat_busy", "no_draft"].includes(t.waitingReason ?? "")
        : t.waitingReason === undefined) &&
      Array.isArray(t.steps) &&
      t.steps.length >= 1 &&
      t.steps.length <= 20 &&
      Number.isSafeInteger(t.cursor) &&
      t.cursor >= 0 &&
      t.cursor < t.steps.length,
  );
  const used = new Set<string>();
  for (const [i, step] of t.steps.entries()) {
    check(
      step &&
        step.index === i &&
        goalText(step.goal) &&
        !step.goal.includes("\0") &&
        ["pending", "writing", "review", "done", "skipped"].includes(
          step.status,
        ) &&
        (step.startedAt === undefined || positive(step.startedAt)) &&
        (step.finishedAt === undefined || positive(step.finishedAt)),
    );
    if (step.draftId !== undefined) {
      check(
        text(step.draftId, 120) &&
          /^draft-\d+-\d+-(new|\d+)$/.test(step.draftId) &&
          !used.has(step.draftId),
      );
      used.add(step.draftId);
    }
    if (step.status === "done")
      check(positive(step.chapterId) && step.draftId && step.finishedAt);
    else check(step.chapterId === undefined);
    if (
      step.status === "writing" ||
      step.status === "review" ||
      step.status === "done"
    )
      check(step.startedAt);
    if (step.status === "review") check(step.draftId);
    if (step.status === "pending" || step.status === "writing")
      check(!step.draftId);
    const closed = step.status === "done" || step.status === "skipped";
    if (!closed) check(!step.finishedAt);
    if (t.status === "completed" || i < t.cursor) check(closed);
    else if (t.status === "cancelled") check(step.status === "skipped");
    else if (i > t.cursor) check(step.status === "pending" && !step.startedAt);
    else {
      check(!closed);
      if (step.status === "writing") check(t.status === "running");
      if (t.status === "running") check(step.status !== "review");
      if (t.status === "waiting")
        check((step.status === "review") === (t.waitingReason === "review"));
    }
  }
  if (t.status === "completed") check(t.cursor === t.steps.length - 1);
}
export function validateAgentBatches(owner: Owner) {
  if (owner.agentBatches === undefined) return;
  check(Array.isArray(owner.agentBatches));
  const ids = new Set<string>();
  let open = 0;
  for (const task of owner.agentBatches) {
    validateTask(task);
    if (owner.localBookId !== undefined)
      check(
        task.steps.every(
          (step) =>
            !step.draftId ||
            step.draftId.startsWith("draft-" + owner.localBookId + "-"),
        ),
      );
    check(!ids.has(task.id));
    ids.add(task.id);
    if (!finished(task)) check(++open === 1);
  }
}

export function newAgentBatch(
  title: string,
  thread: string,
  model: string,
  goals: string[],
  options: BatchOptions = {},
  now = Date.now(),
): AgentBatch {
  if (!validModel(model)) throw Error("请选择可用的文本模型");
  const steps = batchGoals(goals.map((goal) => ({ goal }))).map(
    (goal, index) => ({ goal, index, status: "pending" as const }),
  );
  const task: AgentBatch = {
    id: "batch-" + crypto.randomUUID(),
    thread,
    created: now,
    updatedAt: now,
    model,
    bookTitle: title,
    scope: options.scope?.trim() || `接下来 ${steps.length} 章`,
    styleSkill: options.styleSkill?.trim() || undefined,
    callId: options.callId,
    anchor: options.anchor,
    autoContinue: options.autoContinue !== false,
    status: "running",
    cursor: 0,
    steps,
  };
  validateTask(task);
  return task;
}

export function batchStepMessage(task: AgentBatch) {
  if (task.status !== "running" && task.waitingReason !== "chat_busy")
    return null;
  const step = task.steps[task.cursor];
  if (!step || step.status === "review") return null;
  return [
    `【批量写作 第 ${task.cursor + 1}/${task.steps.length} 章】目标：${step.goal}`,
    task.styleSkill &&
      `沿用作者选择的「${task.styleSkill}」，在写作简报中注明本章目标和所选技能。`,
    "先用 read_book 的 chapters 视图读取目录和章纲，按最近两章正式正文衔接。已有空白章时用 write_prose 指定该章，否则指定末卷生成新章候选。没有章纲时把本章目标写成 plan 一并传入。",
    "只写这一章，保存候选后用一句话说明结果，等待作者采用。不要写下一章。需要作者决定时用 ask_author。",
  ]
    .filter(Boolean)
    .join("\n");
}
export function batchEventMessage(task: AgentBatch) {
  if (task.status !== "completed") return null;
  const done = task.steps.filter((s) => s.status === "done").length,
    skipped = task.steps.length - done;
  return `《${task.bookTitle}》${task.scope}的批量写作已经完成，已采用 ${done} 章${skipped ? "，跳过 " + skipped + " 章" : ""}。请用一两句话说明进展和下一步建议，不要继续生成章节。`;
}

export function batchView(t: AgentBatch): AgentTaskView {
  const {
    id,
    thread,
    created,
    anchor,
    callId,
    status,
    waitingReason: reason,
    autoContinue,
    continuedAt,
    continueSkipped,
  } = t;
  const total = t.steps.length,
    step = t.steps[t.cursor],
    no = t.cursor + 1;
  const done = t.steps.filter((s) => s.status === "done").length;
  const skipped = t.steps.filter((s) => s.status === "skipped").length;
  const review = reason === "review",
    busy = reason === "chat_busy";
  const statusLabel = {
    running: "正在写",
    waiting: review ? "等你采用" : busy ? "等对话空出来" : "等你处理",
    paused: "已暂停",
    failed: "未完成",
    cancelled: "已取消",
    completed: "已完成",
  }[status];
  const hint =
    status === "waiting"
      ? review
        ? `第 ${no} 章已写好，在右侧采用后会自动写下一章。想修改可以在对话里说。`
        : busy
          ? `对话正忙，空出来后自动写第 ${no} 章。`
          : `本轮没有待采用的候选。可以在对话中输入“补写连写第 ${no} 章，${step.goal}”，或点“继续”重新发起。`
      : status === "paused"
        ? "已暂停。已采用的章节保留，继续会从当前这一章接着。"
        : status === "cancelled"
          ? "已取消。已采用的章节保留。"
          : status === "completed" && continueSkipped && !continuedAt
            ? "写完了，没有自动收尾，" + continueSkipped
            : "";
  return {
    kind: "batch",
    id,
    thread,
    created,
    anchor,
    callId,
    title: t.bookTitle,
    scope: t.styleSkill ? t.scope + " · 按「" + t.styleSkill + "」写" : t.scope,
    status,
    statusLabel,
    active: status === "running",
    percent: status === "completed" ? 100 : Math.round((100 * done) / total),
    numbers: [`已采用 ${done}/${total} 章`],
    current: status === "running" ? `正在写第 ${no} 章：${step.goal}` : "",
    hint,
    error: t.error,
    summaryTitle: "结果",
    summary:
      status === "completed"
        ? [`已采用 ${done} 章${skipped ? "，跳过 " + skipped + " 章" : ""}。`]
        : [],
    autoContinue: autoContinue !== false,
    continuedAt,
    continueSkipped,
    actions: {
      pause: status === "running" || status === "waiting",
      resume:
        status === "paused" || status === "failed" || reason === "no_draft",
      retry: status === "failed",
      cancel: !finished(t),
      autoContinue: !finished(t),
      continueNow: status === "completed" && !!continueSkipped && !continuedAt,
    },
    cancelTitle: "取消批量写作",
    cancelText: `还没写的 ${total - done - skipped} 章不再写，已采用的 ${done} 章保留。`,
    result:
      step.draftId && step.status === "review"
        ? { kind: "drafts", id: step.draftId, label: "查看待采用候选" }
        : null,
  };
}
