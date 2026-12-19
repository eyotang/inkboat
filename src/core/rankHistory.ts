import type { RankingRow } from "./charts.ts";
export type Sample = { day: string; rows: RankingRow[] };
export function dayKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function validateRows(rows: RankingRow[]) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500)
    throw Error("榜单行数异常");
  const ids = new Set<string>();
  for (const row of rows) {
    if (
      !row ||
      [row.id, row.title, row.author, row.category, row.value].some(
        (v) => typeof v !== "string",
      ) ||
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
function calendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    day <=
    [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  );
}
export function readHistory(raw: string): Sample[] {
  const value = JSON.parse(raw);
  if (!Array.isArray(value) || value.length > 14) throw Error();
  const days = new Set<string>();
  for (const sample of value) {
    if (
      !sample ||
      !calendarDate(sample.day) ||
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
  const samples = [
    today,
    ...history.filter((x) => calendarDate(x.day) && x.day !== today.day),
  ]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 14);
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
