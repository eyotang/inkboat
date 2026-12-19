import type { Run } from "./writing.ts";
export type Step = { title: string; volume: string; key: string };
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
export function brief(c: Chapter) {
  return JSON.stringify({ 卷: c.volume, 章题: c.title });
}
export function result(owner: Book, c: Chapter) {
  const key = c.step?.key;
  return key
    ? owner.runs.find((r) => r.stepId === key && !r.applied)
    : undefined;
}
export function validateSteps(owner: Book) {
  const keys = new Set<string>();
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
    const { title, volume, key } = c.step;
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
