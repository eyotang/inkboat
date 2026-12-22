import { credited } from "./net.ts";
import type { Library } from "./library.ts";
import type { WordCountMode } from "./wordCount.ts";

type Book = Library["books"][number];
export type Stat = number | null;
export const sumStats = (a: Stat, b: Stat): Stat =>
  a === null || b === null ? null : a + b;
export const statLabel = (n: Stat) => (n === null ? "—" : String(n));
export const ratioLabel = (n: Stat, total: Stat, precision = 1) =>
  n === null || total === null
    ? "—"
    : (total ? Math.round((n * 100 * precision) / total) / precision : 0) + "%";
type Daily = {
  other: Stat;
  ai: Stat;
  gross: Stat;
  keys: Stat;
  pasted: Stat;
  total: Stat;
  active: boolean;
};
const empty = (): Daily => ({
  other: 0,
  ai: 0,
  gross: 0,
  keys: 0,
  pasted: 0,
  total: 0,
  active: false,
});
export function unknownSource(
  d: Pick<Daily, "gross" | "ai" | "keys" | "pasted">,
) {
  if (d.gross === null || d.ai === null || d.keys === null || d.pasted === null)
    return null;
  return d.gross - d.ai - d.keys - d.pasted;
}
function aggregate(
  target: Daily,
  other: Stat,
  ai: Stat,
  active: boolean,
  gross = sumStats(other, ai),
  keys: Stat = 0,
  pasted: Stat = 0,
) {
  target.other = sumStats(target.other, other);
  target.ai = sumStats(target.ai, ai);
  target.gross = sumStats(target.gross, gross);
  target.keys = sumStats(target.keys, other === null ? null : keys);
  target.pasted = sumStats(target.pasted, other === null ? null : pasted);
  target.total = sumStats(target.ai, target.other);
  target.active ||= active;
}

// The old write log is per book. Keep its unknown text-only balances distinct
// from the two counters maintained by subsequent edits on this device.
export function dailyStats(
  books: readonly Book[],
  mode: WordCountMode,
  localOnly = false,
) {
  const out = new Map<string, Daily>();
  function get(day: string) {
    let row = out.get(day);
    if (!row) {
      row = empty();
      out.set(day, row);
    }
    return row;
  }
  for (const book of books) {
    if (!localOnly)
      for (const [key, s] of Object.entries(book.importedStats ?? {})) {
        aggregate(
          get(key),
          mode === "all" ? s.manual : (s.textManual ?? null),
          mode === "all" ? s.ai : (s.textAi ?? null),
          s.manual + s.ai > 0,
        );
      }
    for (const c of book.chapters)
      for (const key of Object.keys(c.days)) {
        const active = credited(c, key) > 0;
        const row = mode === "all" ? c : c.textStats;
        if (
          !row ||
          !Object.hasOwn(row.days, key) ||
          (c.textStats?.incomplete?.[key] && mode === "text")
        ) {
          aggregate(get(key), null, null, active);
        } else {
          const ai = row.aiDays?.[key] ?? 0;
          aggregate(
            get(key),
            credited(row, key) - ai,
            ai,
            active,
            row.days[key],
            row.keyDays?.[key],
            row.pasteDays?.[key],
          );
        }
      }
  }
  return out;
}
function scope(data: Library, current: boolean) {
  return dailyStats(
    current ? [data.books[data.index]] : data.books,
    data.preferences.wordCountMode,
  );
}
function summarize(rows: Daily[]) {
  const sum = empty();
  for (const row of rows)
    aggregate(
      sum,
      row.other,
      row.ai,
      row.active,
      row.gross,
      row.keys,
      row.pasted,
    );
  return { ...sum, unknown: unknownSource(sum) };
}
export function monthGrid(data: Library, date: Date, current: boolean) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const prefix = year + "-" + String(month + 1).padStart(2, "0") + "-";
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const last = new Date(year, month + 1, 0).getDate();
  const days = scope(data, current);
  const rows = Array.from(
    { length: last },
    (_, i) => days.get(prefix + String(i + 1).padStart(2, "0")) ?? empty(),
  );
  const summary = summarize(rows),
    totals = rows.map((r) => r.total);
  const cells = [
    ...Array<number>(first).fill(0),
    ...totals.map((_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(0);
  return {
    ...summary,
    title:
      year +
      " 年 " +
      (month + 1) +
      " 月 · " +
      statLabel(summary.total) +
      " 字 · " +
      (summary.total === null ? "—" : totals.filter(Boolean).length) +
      " 天",
    weeks: Array.from({ length: cells.length / 7 }, (_, i) =>
      cells.slice(i * 7, i * 7 + 7),
    ),
    totals,
    models: rows.map((r) => r.ai),
    manual: rows.map((r) => r.other),
  };
}
export function activity(
  data: Library,
  current: boolean,
  now = new Date(),
  range: 7 | 15 | 30 = 7,
) {
  const days = scope(data, current);
  function value(ago: number) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    const key = [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
    return days.get(key) ?? empty();
  }
  const today = value(0);
  let streak = 0;
  const first = today.active ? 0 : 1;
  while (streak < days.size && value(streak + first).active) streak++;
  const series = Array.from({ length: range }, (_, i) => value(range - 1 - i));
  const period = summarize(series);
  return {
    today: today.total,
    todayManual: today.other,
    todayGross: today.gross,
    todayAI: today.ai,
    todayKeys: today.keys,
    todayPasted: today.pasted,
    todayUnknown: unknownSource(today),
    streak,
    week: series.slice(-7).map((r) => r.total),
    max: Math.max(1, ...series.map((r) => r.total ?? 0)),
    series: series.map(({ ai, other, total }) => ({ ai, other, total })),
    ai: period.ai,
    other: period.other,
    total: period.total,
  };
}
