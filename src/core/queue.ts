import type { Run } from "./writing.ts";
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
export function brief(c: Chapter, previous?: string) {
  return JSON.stringify({
    卷: c.volume,
    章题: c.title,
    目标: c.step?.goal,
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
  volume: string;
  title: string;
  body: string;
  formatted: unknown;
  rich: unknown;
  step: Step | null;
};
type Book = { runs: Run[]; chapters: Chapter[] };
