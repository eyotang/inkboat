import type { WorkflowStatus, WorkflowTask } from "./workflowTask.ts";

// Only a request owned by this window is live. A cold snapshot may still
// carry its last running status, including a plot awaiting confirmation.
export function workflowStatus(
  task: Pick<WorkflowTask, "status" | "review"> | undefined,
  live: boolean,
): WorkflowStatus | undefined {
  const status = task?.status;
  if (!live && (status === "queued" || status === "running"))
    return task?.review ? "review_required" : "interrupted";
  return status;
}

export function workflowLocks(
  status: WorkflowStatus | undefined,
  target: boolean,
  workflowMode: boolean,
  waitingForTarget = false,
) {
  const writing = status === "queued" || status === "running";
  const content = writing && (target || waitingForTarget);
  const halted =
    status === "paused" || status === "failed" || status === "interrupted";
  return {
    content,
    structure: writing || status === "review_required",
    // A stopped author can type into a partial draft. In workflow mode its
    // checkpoint still owns the next AI edit until reviewed or canceled.
    action: content || (workflowMode && (writing || (halted && target))),
  };
}
