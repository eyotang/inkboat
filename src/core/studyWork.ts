import type { book } from "./library.ts";
import type { studyPlan } from "./report.ts";

type Chapter = ReturnType<typeof book>["chapters"][number];
type Plan = ReturnType<typeof studyPlan>;
export const batchLimit = 5;
export function studyPosition(position: number, total: number, chapter: Chapter) {
  return "全书序号 " + position + " / " + total + " · " + chapter.volume + " · " + chapter.title;
}
export function studyRows(chapters: Chapter[], plan: Plan) {
  const indexed = new Map(plan.items.map((r) => [r.chapter, r]));
  return chapters.map((chapter, i) => {
    const item = indexed.get(chapter);
    const work = chapter.studyWork;
    const status = work && work.key === item?.key ? work.state : undefined;
    const error =
      status === "invalid"
        ? "结果格式无效"
        : status === "unavailable"
          ? "模型未返回完整结果"
          : "";
    const done = !!item?.analysis;
    return {
      chapter,
      number: i + 1,
      key: item?.key,
      done,
      error,
      resumable: !!status,
      words: chapter.body.replace(/\s/g, "").length,
      state: !item ? "空章" : error ? "失败" : done ? "已拆" : "待拆",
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
