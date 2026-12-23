// Shared task-card contract for the reference implementation's four conversation task providers.
// IDs are local to the library. A control always has an owning book and thread.
export type AgentTaskKind = "breakdown" | "distillation" | "batch" | "cover";
export type AgentTaskStatus =
  | "running"
  | "pausing"
  | "paused"
  | "waiting"
  | "failed"
  | "cancelled"
  | "completed";
export type AgentTaskAction = "pause" | "resume" | "cancel";
export type AgentTaskMeta = {
  id: string;
  thread: string;
  created: number;
  autoContinue?: boolean;
  continuedAt?: number;
  continueSkipped?: string;
};
export type AgentTaskView = AgentTaskMeta & {
  kind: AgentTaskKind;
  callId?: string;
  anchor?: number;
  title: string;
  scope: string;
  status: AgentTaskStatus;
  statusLabel: string;
  active: boolean;
  percent: number;
  numbers: string[];
  current: string;
  hint: string;
  error?: string | null;
  summaryTitle: string;
  summary: string[];
  actions: {
    pause: boolean;
    resume: boolean;
    retry: boolean;
    cancel: boolean;
    autoContinue: boolean;
    continueNow: boolean;
  };
  result: {
    kind: "report" | "skill" | "cover" | "drafts";
    id: string;
    label: string;
  } | null;
  cancelTitle: string;
  cancelText: string;
};
export const taskIdPattern =
  "^(?:research|batch|cover)-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$";
export function validateAgentMeta(t: AgentTaskMeta) {
  if (
    !t ||
    !Number.isSafeInteger(t.created) ||
    t.created <= 0 ||
    typeof t.thread !== "string" ||
    !t.thread.trim() ||
    t.thread.length > 128 ||
    typeof t.id !== "string" ||
    !new RegExp(taskIdPattern).test(t.id) ||
    (t.autoContinue !== undefined && typeof t.autoContinue !== "boolean") ||
    (t.continuedAt !== undefined &&
      (!Number.isSafeInteger(t.continuedAt) || t.continuedAt <= 0)) ||
    (t.continueSkipped !== undefined &&
      (typeof t.continueSkipped !== "string" || t.continueSkipped.length > 500))
  )
    throw Error("对话任务标识或续聊记录异常");
}

export type AgentEvent = {
  kind: "batch_chapter" | `${AgentTaskKind}_completed`;
  taskId: string;
  label: string;
};
const eventNames = {
  batch_chapter: "开始写下一章",
  batch_completed: "批量写作完成",
  cover_completed: "封面已生成",
  breakdown_completed: "拆完，自动接着分析",
  distillation_completed: "蒸馏完成，自动接着说",
};
export function agentEvent(
  kind: AgentEvent["kind"],
  taskId: string,
  title: string,
  scope = "",
): AgentEvent {
  return {
    kind,
    taskId,
    label:
      "《" +
      title.slice(0, 100) +
      "》" +
      scope.slice(0, 100) +
      " " +
      eventNames[kind],
  };
}
export function validAgentEvent(value: AgentEvent) {
  return (
    !!value &&
    typeof value.kind === "string" &&
    Object.hasOwn(eventNames, value.kind) &&
    typeof value.taskId === "string" &&
    new RegExp(taskIdPattern).test(value.taskId) &&
    value.taskId.startsWith(
      value.kind.startsWith("batch_")
        ? "batch-"
        : value.kind === "cover_completed"
          ? "cover-"
          : "research-",
    ) &&
    typeof value.label === "string" &&
    !!value.label.trim() &&
    value.label.length <= 250
  );
}
