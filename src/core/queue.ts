import { validWorkflowVolume, type WorkflowVolume } from "./workflowVolume.ts";
import type { Run } from "./writing.ts";
export type ProsePlan = {
  targetWords: string;
  chapterTargetWords: string;
  perspective: string;
  settings: string;
  volumes: WorkflowVolume[];
  sellingPoint?: string;
  storyHook?: string;
  writingRules?: string;
  writingStyle?: string;
  narrativeStyle?: string;
  coreSetting?: string;
  storyLine?: string;
  worldItems?: string[];
};
export type ChapterPlan = {
  summary: string;
  detail: string;
  expanded: boolean;
  outlineSource?: "user" | "volume_ai" | "phase_a";
  planMeta?: { source: "agent"; beats: string[]; characters: string[] };
};
export function validPlanMeta(
  value: unknown,
): value is NonNullable<ChapterPlan["planMeta"]> {
  const meta = value as ChapterPlan["planMeta"];
  const list = (items: unknown, limit: number) =>
    Array.isArray(items) &&
    items.length <= limit &&
    items.every(
      (v) =>
        typeof v === "string" &&
        !!v.trim() &&
        v.length <= 160 &&
        !v.includes("\0"),
    );
  return (
    !!meta &&
    meta.source === "agent" &&
    list(meta.beats, 8) &&
    list(meta.characters, 12)
  );
}
export function validateChapterPlan(plan?: ChapterPlan) {
  if (
    plan !== undefined &&
    (!plan ||
      typeof plan.summary !== "string" ||
      typeof plan.detail !== "string" ||
      typeof plan.expanded !== "boolean" ||
      (plan.outlineSource !== undefined &&
        !["user", "volume_ai", "phase_a"].includes(plan.outlineSource)) ||
      (plan.planMeta !== undefined && !validPlanMeta(plan.planMeta)))
  )
    throw Error("工作流章节计划异常");
}
export type Step = {
  title: string;
  volume: string;
  key: string;
  goal?: string;
  order?: number;
};
export function goalText(goal: unknown): goal is string {
  return (
    typeof goal === "string" &&
    !!goal.trim() &&
    !/[\r\n]/.test(goal) &&
    goal.length <= 200
  );
}
export function batchGoals(rows: unknown) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 20)
    throw Error("连写需要 1 至 20 章");
  return rows.map((row) => {
    if (!row || Object.keys(row).length !== 1 || !goalText(row.goal))
      throw Error("每章目标限一行 200 字");
    return row.goal.trim();
  });
}
export function blank(c: Chapter) {
  return !c.body && !c.formatted && !c.rich;
}
export function unchanged(c: Chapter) {
  return (
    !!c.step &&
    c.title === c.step.title &&
    c.volume === c.step.volume &&
    blank(c)
  );
}
export function enqueue(owner: Book) {
  for (const c of owner.chapters)
    if (blank(c) && !c.step)
      c.step = { title: c.title, volume: c.volume, key: "" };
}
export function planned(c: Chapter, plan?: ProsePlan) {
  // The independent, manually planned batch has its own reviewed payload.
  return !c.step?.goal ? c.prosePlan : undefined;
}
export function brief(c: Chapter, previous?: string, plan?: ProsePlan) {
  const cur = planned(c, plan);
  return JSON.stringify({
    卷: c.volume,
    章题: c.title,
    目标: c.step?.goal,
    ...(cur
      ? {
          本卷概要:
            plan?.volumes.find((v) => v.title === c.volume)?.summary ||
            undefined,
          本章规划: cur.summary || undefined,
          本章细纲: cur.detail || undefined,
          情节节拍: cur.planMeta?.beats,
          出场角色: cur.planMeta?.characters,
          全书目标字数: plan?.targetWords || undefined,
          本章目标字数: plan?.chapterTargetWords || undefined,
          故事视角: plan?.perspective || undefined,
          故事设定: plan?.settings || undefined,
        }
      : {}),
    上章末尾: previous,
  });
}
export function result(owner: Book, c: Chapter) {
  const key = c.step?.key;
  return key
    ? owner.runs.find((r) => r.stepId === key && !r.applied)
    : undefined;
}
export function validateSteps(owner: Book) {
  const plan = owner.prosePlan;
  if (
    plan !== undefined &&
    (!plan ||
      typeof plan.targetWords !== "string" ||
      typeof plan.chapterTargetWords !== "string" ||
      typeof plan.perspective !== "string" ||
      typeof plan.settings !== "string" ||
      [
        plan.sellingPoint,
        plan.storyHook,
        plan.writingRules,
        plan.writingStyle,
        plan.narrativeStyle,
        plan.coreSetting,
        plan.storyLine,
      ].some((v) => v !== undefined && typeof v !== "string") ||
      (plan.worldItems !== undefined &&
        (!Array.isArray(plan.worldItems) ||
          plan.worldItems.some((v) => typeof v !== "string"))) ||
      !Array.isArray(plan.volumes) ||
      plan.volumes.some((v) => !validWorkflowVolume(v)))
  )
    throw Error("工作流写作计划异常");
  const keys = new Set<string>();
  const orders = new Set<number>();
  for (const r of owner.runs) {
    if (r.stepId === undefined) continue;
    if (
      typeof r.stepId !== "string" ||
      !r.stepId ||
      keys.has(r.stepId) ||
      r.task !== "正文"
    )
      throw Error("逐章记录异常");
    keys.add(r.stepId);
  }
  for (const c of owner.chapters) {
    if (c?.step == null) continue;
    const { title, volume, key, goal, order } = c.step;
    if (goal !== undefined || order !== undefined) {
      if (
        !goalText(goal) ||
        order === undefined ||
        !Number.isInteger(order) ||
        order < 1 ||
        order > 20 ||
        orders.has(order)
      )
        throw Error("连写目标异常");
      orders.add(order);
    }
    if (
      typeof title !== "string" ||
      typeof volume !== "string" ||
      typeof key !== "string" ||
      (key && (!keys.delete(key) || !result(owner, c)))
    )
      throw Error("逐章断点异常");
  }
}
export function attach(owner: Book, c: Chapter, run: Run) {
  let id = run.time + "-" + owner.runs.length;
  while (owner.runs.some((r) => r.stepId === id)) id += "x";
  run.stepId = id;
  c.step!.key = id;
  owner.runs.unshift(run);
}
type Chapter = {
  prosePlan?: ChapterPlan;
  volume: string;
  title: string;
  body: string;
  formatted: unknown;
  rich: unknown;
  step: Step | null;
};
type Book = { runs: Run[]; chapters: Chapter[]; prosePlan?: ProsePlan };
