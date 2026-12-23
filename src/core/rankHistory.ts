import { calendarDate } from "./dates.ts";
import type { RankingRow } from "./charts.ts";
const retentionMs = 120 * 86400000;
const manualInterval = 30 * 60000;
export function recentSample(
  sample: Sample | undefined,
  now: number,
  manual: boolean,
) {
  if (!sample || sample.day !== dayKey(new Date(now))) return false;
  return !manual || now - (sample.fetchedAt ?? 0) < manualInterval;
}
export type Sample = {
  day: string;
  fetchedAt?: number;
  rows: RankingRow[];
  origin?: "scroll" | "file";
};
export function dayKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function validateRows(rows: RankingRow[], limit = 500) {
  if (!Array.isArray(rows) || !rows.length || rows.length > limit)
    throw Error("榜单行数异常");
  const ids = new Set<string>();
  for (const row of rows) {
    if (
      !row ||
      [row.id, row.title, row.author, row.category, row.value].some(
        (v) => typeof v !== "string",
      ) ||
      (row.missingBookId !== undefined &&
        typeof row.missingBookId !== "boolean") ||
      (row.sourceRank !== undefined &&
        (!Number.isSafeInteger(row.sourceRank) || row.sourceRank < 1)) ||
      (row.rankChange !== undefined && !Number.isSafeInteger(row.rankChange)) ||
      [
        row.coverUrl,
        row.bookHost,
        row.metricText,
        row.primary,
        row.sourceCategory,
        row.mainCategory,
        row.subCategory,
        row.intro,
        row.status,
        row.updated,
        row.chapter,
      ].some((v) => v !== undefined && typeof v !== "string") ||
      !row.id.trim() ||
      row.id !== row.id.trim() ||
      !row.title.trim() ||
      !row.category.trim() ||
      ids.has(row.id)
    )
      throw Error("榜单行异常");
    ids.add(row.id);
  }
}
export function recoverHistory(raw: string) {
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries)) throw Error();
  const rows: Sample[] = [];
  for (const item of entries) {
    try {
      const sample = readHistory(JSON.stringify([item]))[0];
      if (!rows.some((x) => x.day === sample.day)) rows.push(sample);
    } catch {}
  }
  return { rows, skipped: entries.length - rows.length };
}
export function readHistory(raw: string): Sample[] {
  const value = JSON.parse(raw);
  if (!Array.isArray(value)) throw Error();
  const days = new Set<string>();
  for (const sample of value) {
    if (
      !sample ||
      (sample.fetchedAt !== undefined &&
        (!Number.isSafeInteger(sample.fetchedAt) || sample.fetchedAt < 0)) ||
      !calendarDate(sample.day) ||
      (sample.origin !== undefined &&
        !["scroll", "file"].includes(sample.origin)) ||
      days.has(sample.day) ||
      !Array.isArray(sample.rows) ||
      !sample.rows.length ||
      sample.rows.length > 500
    )
      throw Error();
    days.add(sample.day);
    validateRows(sample.rows);
  }
  return value;
}
export function combine(pages: RankingRow[][]) {
  const ids = new Set<string>();
  const rows: RankingRow[] = [];
  if (
    pages.length !== 5 ||
    pages.some((page) => !page.length || page.length > 100)
  )
    throw Error();
  for (const page of pages) validateRows(page);
  for (const page of pages)
    for (const row of page)
      if (!ids.has(row.id)) {
        ids.add(row.id);
        rows.push(row);
      }
  return rows;
}
export function record(history: Sample[], today: Sample) {
  if (!calendarDate(today.day)) throw Error("采样日期无效");
  validateRows(today.rows);
  // The reference implementation prunes only after a successful crawl. Keep the cutoff
  // day itself, including when local UTC offsets changed over the interval.
  const captured =
    today.fetchedAt ?? new Date(today.day + "T12:00:00").getTime();
  const cutoff =
    today.origin === "file" ? "" : dayKey(new Date(captured - retentionMs));
  const samples = [
    today,
    ...history.filter(
      (x) => calendarDate(x.day) && x.day !== today.day && x.day >= cutoff,
    ),
  ].sort((a, b) => b.day.localeCompare(a.day));
  const prior = samples.find((x) => x.day < today.day);
  const counts = (rows: RankingRow[]) => {
    const m = new Map<string, number>();
    for (const row of rows) m.set(row.category, (m.get(row.category) ?? 0) + 1);
    return m;
  };
  const now = counts(today.rows),
    old = counts(prior?.rows ?? []);
  const changes = [...new Set([...now.keys(), ...old.keys()])].map((k) => {
    const count = now.get(k) ?? 0;
    const delta = count - (old.get(k) ?? 0);
    return (
      k +
      " " +
      count +
      (prior ? "（" + (delta > 0 ? "+" : "") + delta + "）" : "")
    );
  });
  return {
    samples,
    prior,
    summary:
      today.day +
      " · 去重后 " +
      today.rows.length +
      " 本" +
      (prior ? " · 对比 " + prior.day : " · 暂无较早日期样本") +
      "\n分类数量 " +
      changes.join(" · "),
  };
}
