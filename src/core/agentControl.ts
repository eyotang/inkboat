import { taskIdPattern, type AgentTaskView } from "./agentTasks.ts";

type HeldTask = { id: string; revision: number; wasRunning: boolean };
export type AgentControl = {
  thread: string;
  state: "active" | "paused" | "ended";
  revision: number;
  heldTasks: HeldTask[];
  resumeAgent: boolean;
};
type Owner = { agentControls?: AgentControl[] };
type Action = "pause" | "end" | "resume" | "begin" | "release_task";
type Options = {
  revision?: number;
  taskId?: string;
  resumeAgent?: boolean;
  views?: AgentTaskView[];
};
const taskId = new RegExp(taskIdPattern);
const threadValid = (s: string) =>
  typeof s === "string" &&
  !!s.trim() &&
  s.length <= 128 &&
  !/[\0-\x1f\x7f]/.test(s);

export function validateAgentControls(rows?: AgentControl[]) {
  if (rows === undefined) return;
  if (!Array.isArray(rows)) throw Error("会话执行记录无效");
  const threads = new Set<string>(),
    tasks = new Set<string>();
  for (const row of rows) {
    if (
      !row ||
      !threadValid(row.thread) ||
      threads.has(row.thread) ||
      !["active", "paused", "ended"].includes(row.state) ||
      !Number.isSafeInteger(row.revision) ||
      row.revision < (row.state === "active" ? 0 : 1) ||
      typeof row.resumeAgent !== "boolean" ||
      (row.resumeAgent && row.state !== "paused") ||
      !Array.isArray(row.heldTasks)
    )
      throw Error("会话执行状态或版本无效");
    threads.add(row.thread);
    for (const held of row.heldTasks) {
      if (
        !held ||
        typeof held.id !== "string" ||
        !taskId.test(held.id) ||
        tasks.has(held.id) ||
        typeof held.wasRunning !== "boolean" ||
        !Number.isSafeInteger(held.revision) ||
        held.revision < 1 ||
        held.revision > row.revision ||
        (row.state === "active" && held.revision === row.revision)
      )
        throw Error("会话暂挂任务无效");
      tasks.add(held.id);
    }
  }
}

export function readAgentControl(owner: Owner, thread: string): AgentControl {
  return (
    owner.agentControls?.find((row) => row.thread === thread) ?? {
      thread,
      state: "active",
      revision: 0,
      heldTasks: [],
      resumeAgent: false,
    }
  );
}

export function allowsTask(control: AgentControl, id: string) {
  return (
    control.state === "active" &&
    !control.heldTasks.some((task) => task.id === id)
  );
}

function hold(control: AgentControl, views: AgentTaskView[]) {
  const ids = new Set(control.heldTasks.map((item) => item.id));
  for (const view of views) {
    if (view.thread !== control.thread || ids.has(view.id)) continue;
    const wasRunning = ["running", "waiting", "pausing"].includes(view.status);
    const pendingSummary =
      view.status === "completed" &&
      view.autoContinue === true &&
      !view.continuedAt;
    if (!wasRunning && !pendingSummary) continue;
    control.heldTasks.push({
      id: view.id,
      revision: control.revision,
      wasRunning,
    });
    ids.add(view.id);
  }
}

// Build the next row first. A failed compare, invalid task ID or exhausted
// revision must not partially mutate an earlier snapshot held by the UI.
export function changeAgentControl(
  owner: Owner,
  thread: string,
  action: Action,
  options: Options = {},
) {
  if (!threadValid(thread)) throw Error("会话编号缺失或无效");
  const prior = readAgentControl(owner, thread);
  if (
    (action === "resume" || options.revision !== undefined) &&
    options.revision !== prior.revision
  )
    throw Error("暂停状态已改变，请重新确认后继续");
  const control: AgentControl = {
    ...prior,
    heldTasks: prior.heldTasks.map((t) => ({ ...t })),
  };
  const releasedTasks: HeldTask[] = [];
  let resumeAgent = false;
  const increment = () => {
    if (control.revision === Number.MAX_SAFE_INTEGER)
      throw Error("运行状态版本超限");
    control.revision++;
  };
  switch (action) {
    case "pause":
    case "end": {
      increment();
      if (action === "pause" && prior.state === "ended") break;
      if (action === "pause" && prior.state === "paused") {
        // Repeated pauses extend the same hold, without reclaiming tasks
        // left behind by an earlier instruction.
        for (const task of control.heldTasks)
          if (task.revision === prior.revision)
            task.revision = control.revision;
      } else {
        control.resumeAgent =
          action === "pause" && options.resumeAgent === true;
      }
      control.state = action === "pause" ? "paused" : "ended";
      hold(control, options.views ?? []);
      break;
    }
    case "resume":
    case "begin":
    case "release_task": {
      if (action === "resume") {
        if (prior.state !== "paused")
          throw Error("只有已暂停的阶段可以继续，已结束的阶段请发送新要求");
        resumeAgent = prior.resumeAgent;
      }
      if (
        action === "release_task" &&
        (typeof options.taskId !== "string" || !taskId.test(options.taskId))
      )
        throw Error("缺少要继续的任务");
      control.heldTasks = control.heldTasks.filter((item) => {
        const release =
          action === "resume"
            ? item.revision === prior.revision
            : action === "release_task" && item.id === options.taskId;
        if (release) releasedTasks.push(item);
        return !release;
      });
      if (prior.state === "active" && !releasedTasks.length)
        return { control: prior, releasedTasks, resumeAgent };
      if (prior.state !== "active") increment();
      control.state = "active";
      control.resumeAgent = false;
      break;
    }
    default:
      throw Error("未知会话控制动作");
  }
  const rows = owner.agentControls?.slice() ?? [];
  const index = rows.findIndex((r) => r.thread === thread);
  if (index < 0) rows.push(control);
  else rows[index] = control;
  validateAgentControls(rows);
  owner.agentControls = rows;
  return { control, releasedTasks, resumeAgent };
}
