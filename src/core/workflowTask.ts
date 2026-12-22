import { validateChapterPlan, type ChapterPlan } from "./queue.ts";
// The document stores resumable work. Request controllers and model credentials
// belong to the window and are deliberately absent from a library snapshot.
const statuses = [
  "queued",
  "running",
  "paused",
  "interrupted",
  "failed",
  "review_required",
  "canceled",
  "succeeded",
] as const;
export type WorkflowStatus = (typeof statuses)[number];
export type WorkflowNotice = { issues: string[]; summary: string };
export type WorkflowTask = {
  id: string;
  status: WorkflowStatus;
  model: string;
  stage: string;
  errorMessage: string;
  currentChapterTitle: string;
  currentChapterId: string;
  chapterNo: number;
  finishedChapters: number;
  totalChapters: number;
  remainingChapters: number;
  progress: number;
  generatedWords: number;
  totalGeneratedWords: number;
  updatedAt: number;
  logs: { time: string; text: string }[];
  single?: boolean;
  storyLinks?: string[];
  checkpoint?: { source: string; text: string; complete: boolean };
  review?: WorkflowNotice;
  suggestions?: WorkflowNotice;
  plot?: {
    title: string;
    summary: string;
    version: string;
    instruction: string;
  };
  preRewrite?: {
    title: string;
    body: string;
    plan?: ChapterPlan;
    version: string;
  };
  rewrite?: { instruction: string; baseText: string };
};
export function createTask(model: string, remaining: number): WorkflowTask {
  return {
    id: crypto.randomUUID(),
    model,
    status: "queued",
    stage: "等待开始",
    currentChapterTitle: "",
    currentChapterId: "",
    chapterNo: 0,
    totalChapters: remaining,
    remainingChapters: remaining,
    finishedChapters: 0,
    generatedWords: 0,
    totalGeneratedWords: 0,
    progress: 0,
    errorMessage: "",
    updatedAt: Date.now(),
    logs: [],
  };
}
export function isUnfinished(task?: WorkflowTask) {
  return !!task && task.status !== "succeeded" && task.status !== "canceled";
}
export function stage(
  task: WorkflowTask,
  text: string,
  status: WorkflowStatus = "running",
) {
  task.status = status;
  task.stage = text;
  task.updatedAt = Date.now();
  const at = new Date(task.updatedAt);
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  task.logs = [...task.logs.slice(-99), { time, text }];
}
export function updateWords(t: WorkflowTask, text: string) {
  const n = text.replace(/\s/g, "").length;
  t.totalGeneratedWords =
    Math.max(0, t.totalGeneratedWords - t.generatedWords) + n;
  t.generatedWords = n;
}
export function updateProgress(t: WorkflowTask, n: number) {
  t.remainingChapters = n;
  t.totalChapters = t.finishedChapters + n;
  t.progress = Math.min(
    99,
    Math.round((t.finishedChapters * 100) / Math.max(1, t.totalChapters)),
  );
}
export function validateWorkflow(owner: {
  workflow?: WorkflowTask;
  workflowModel?: string;
  chapters: { workflowId?: string; workflowIncomplete?: boolean }[];
}) {
  const t = owner.workflow;
  const str = (v: unknown) => typeof v === "string";
  if (owner.workflowModel !== undefined && !str(owner.workflowModel))
    throw Error("自动生文模型无效");
  const ids = new Set<string>();
  for (const c of owner.chapters) {
    if (
      c.workflowIncomplete !== undefined &&
      typeof c.workflowIncomplete !== "boolean"
    )
      throw Error("章节生成标记无效");
    const id = c.workflowId;
    if (id === undefined) continue;
    if (!str(id) || !id.trim() || ids.has(id))
      throw Error("自动生文章节标识无效");
    ids.add(id);
  }
  if (t === undefined) return;
  if (t?.preRewrite !== undefined) {
    const p = t.preRewrite;
    if (!t.single || !p || ![p.title, p.body, p.version].every(str))
      throw Error("重写原稿无效");
    validateChapterPlan(p.plan);
  }
  if (
    !t ||
    !statuses.includes(t.status) ||
    (t.single !== undefined && typeof t.single !== "boolean") ||
    (t.storyLinks !== undefined &&
      (!Array.isArray(t.storyLinks) ||
        t.storyLinks.some(
          (link) => !str(link) || !/^[a-f0-9]{64}$/.test(link),
        ))) ||
    ![
      t.id,
      t.model,
      t.stage,
      t.errorMessage,
      t.currentChapterTitle,
      t.currentChapterId,
    ].every(str) ||
    !t.id.trim() ||
    ![
      t.progress,
      t.chapterNo,
      t.finishedChapters,
      t.totalChapters,
      t.remainingChapters,
      t.generatedWords,
      t.totalGeneratedWords,
      t.updatedAt,
    ].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    t.progress > 100 ||
    t.finishedChapters > t.totalChapters ||
    !Array.isArray(t.logs) ||
    t.logs.length > 100 ||
    t.logs.some((l) => !l || !str(l.time) || !str(l.text)) ||
    (t.checkpoint !== undefined &&
      (!t.checkpoint ||
        !str(t.checkpoint.source) ||
        !str(t.checkpoint.text) ||
        typeof t.checkpoint.complete !== "boolean")) ||
    (t.rewrite !== undefined &&
      (!t.rewrite ||
        !str(t.rewrite.instruction) ||
        !str(t.rewrite.baseText))) ||
    (t.plot !== undefined &&
      (!t.plot ||
        ![
          t.plot.title,
          t.plot.summary,
          t.plot.version,
          t.plot.instruction,
        ].every(str) ||
        !t.review)) ||
    (t.status === "review_required" && (!t.review || !t.currentChapterId)) ||
    [t.review, t.suggestions].some(
      (r) =>
        r !== undefined &&
        (!r ||
          !Array.isArray(r.issues) ||
          !r.issues.every(str) ||
          !str(r.summary)),
    )
  )
    throw Error("自动生文断点无效");
}
