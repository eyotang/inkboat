import type { book } from "./library.ts";
import type { studyPlan } from "./report.ts";

type Chapter = ReturnType<typeof book>["chapters"][number];
type Plan = ReturnType<typeof studyPlan>;
export const batchLimit = 5;

// reference_import.rs counts non-whitespace Unicode scalar values.
export function studyWords(body: string) {
  let words = 0;
  for (const char of body) if (!/\p{White_Space}/u.test(char)) words++;
  return words;
}
export function studyPosition(
  position: number,
  total: number,
  chapter: Chapter,
) {
  return (
    "全书序号 " +
    position +
    " / " +
    total +
    " · " +
    chapter.volume +
    " · " +
    chapter.title
  );
}
export function checkpointState(chapter: Chapter, key?: string) {
  const work = chapter.studyWork;
  return work && work.key === key ? work.state : undefined;
}

// A pending marker requires a matching local job or an active desktop lock.
export function studyRows(
  chapters: Chapter[],
  plan: Plan,
  live: readonly Chapter[] = [],
) {
  const indexed = new Map(plan.items.map((r) => [r.chapter, r]));
  return chapters.map((chapter, i) => {
    const item = indexed.get(chapter);
    const status = checkpointState(chapter, item?.key);
    const error =
      status === "invalid"
        ? "结果格式无效"
        : status === "unavailable"
          ? "模型未返回完整结果"
          : status === "pending" && !live.includes(chapter)
            ? "拆解中断，可重试"
            : "";
    const done = !!(item?.analysis ?? item?.retained);
    return {
      chapter,
      number: i + 1,
      key: item?.key,
      done,
      error,
      resumable: !!error,
      words: studyWords(chapter.body),
      state: !item
        ? "空章"
        : error
          ? "失败"
          : status
            ? "拆解中"
            : done
              ? "已拆"
              : "待拆",
    };
  });
}
export type StudyRow = ReturnType<typeof studyRows>[number];
export const filters = ["全部", "已拆", "待拆", "失败"] as const;
export type StudyFilter = (typeof filters)[number];
export function matching(rows: StudyRow[], filter: StudyFilter, query: string) {
  const term = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (filter === "全部" || filter === row.state) &&
      (!term ||
        (/^\d+$/.test(term)
          ? row.number === Number(term)
          : [
              row.chapter.volume,
              row.chapter.title,
              "第" + row.number + "章",
            ].some((t) => t.toLowerCase().includes(term)))),
  );
}
export function selectionLabel(rows: StudyRow[]) {
  return (
    "第" +
    rows.map((row) => row.number).join("、") +
    "章 · 共 " +
    rows.reduce((sum, r) => sum + r.words, 0) +
    " 字"
  );
}

// The workbench estimates against the entire directory, independently of
// filters or an explicit multi-selection. A failed retry can retain an old card.
export function upcoming(rows: StudyRow[]) {
  return rows
    .filter((row) => row.state === "待拆" || row.state === "失败")
    .slice(0, batchLimit);
}
export function batchCaption(rows: StudyRow[]) {
  const words = rows.reduce((sum, row) => sum + row.words, 0);
  const size =
    words >= 10000 ? (words / 10000).toFixed(1) + " 万字" : words + " 字";
  return {
    summary: rows.length
      ? "本次将拆 " + rows.length + " 章 · 约 " + size
      : "暂无可拆章节",
    label: "批量拆解后 " + (rows.length || batchLimit) + " 章",
  };
}
// Keep the first completed chapter visible even for a long serial.
export function studyPercent(done: number, count: number) {
  if (!count || !done) return "0%";
  if (done >= count) return "100%";
  const tenths = Math.floor(done * 1000 / count);
  return tenths ? tenths / 10 + "%" : "<0.1%";
}

export function projectProgress(rows: StudyRow[], running: boolean) {
  rows = rows.filter((r) => r.state !== "空章");
  const done = rows.filter((r) => r.state === "已拆").length;
  const progress = studyPercent(done, rows.length);
  if (running) return "拆解中 " + progress;
  if (rows.length && done === rows.length) return "已完成";
  if (rows.some((r) => r.error)) return "失败 · 已完成 " + progress;
  return done ? "已拆解 " + progress : "待拆解";
}
