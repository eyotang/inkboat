import { distribution, positions, type RankingRow } from "./charts.ts";
import { dayKey, type Sample } from "./rankHistory.ts";

export type RankBucket = {
  code: string;
  category: string;
  history: Sample[];
  invalid: boolean;
};
export type TrendLine = { name: string; values: (number | null)[] };
export function rankDates(end: string, days: number) {
  const count = Math.min(60, Math.max(2, days));
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(end + "T12:00:00");
    date.setDate(date.getDate() - count + i + 1);
    return dayKey(date);
  });
}

// The All table uses readership. Analysis needs each book's best *source* rank.
export function analyzeSources(
  buckets: RankBucket[],
  today: string,
  statDate: string,
  source: string,
) {
  const byDay = new Map<string, RankingRow[][]>();
  const categories: RankingRow[] = [];
  const selected = buckets.find((b) => b.code === source) ?? buckets[0];
  const history = (selected?.history ?? [])
    .filter((s) => s.day <= today)
    .sort((a, b) => b.day.localeCompare(a.day));
  const target = statDate
    ? history.find((s) => s.day === statDate)
    : history[0];
  const prior = target && history.find((s) => s.day < target.day);
  for (const bucket of buckets) {
    let current: Sample | undefined;
    for (const sample of bucket.history) {
      if (sample.day > today) continue;
      const lists = byDay.get(sample.day) ?? [];
      lists.push(sample.rows);
      byDay.set(sample.day, lists);
      if (
        statDate
          ? sample.day === statDate
          : !current || sample.day > current.day
      )
        current = sample;
    }
    // Distribution counts every appearance, even if another category also lists it.
    if (current) categories.push(...current.rows);
  }
  function best(day: string) {
    const books = new Map<string, { row: RankingRow; rank: number }>();
    for (const rows of byDay.get(day) ?? [])
      rows.forEach((row, i) => {
        const key = row.id || row.title,
          rank = row.sourceRank ?? i + 1;
        if ((books.get(key)?.rank ?? Infinity) > rank)
          books.set(key, { row, rank });
      });
    return books;
  }
  function tags(days: number) {
    const dates = rankDates(today, days);
    const totals = new Map<
      string,
      { name: string; values: number[]; total: number }
    >();
    dates.forEach((date, index) => {
      for (const { row } of best(date).values()) {
        const name = (
          row.subCategory ||
          (row.sourceCategory ?? (row.category || row.primary || ""))
        ).trim();
        if (!name || name === "未分类") continue;
        const entry = totals.get(name) ?? {
          name,
          values: Array<number>(dates.length).fill(0),
          total: 0,
        };
        entry.values[index]++;
        entry.total++;
        totals.set(name, entry);
      }
    });
    return {
      dates,
      lines: [...totals.values()].sort((a, b) => b.total - a.total).slice(0, 6),
    };
  }
  function compare(days: number, rows: RankingRow[]) {
    const dates = rankDates(statDate || today, days);
    const lines = rows.map((row) => ({
      name: row.title,
      values: [] as (number | null)[],
    }));
    for (const date of dates) {
      const books = best(date);
      rows.forEach((row, i) => {
        const match = books.get(row.id);
        if (match) lines[i].name = match.row.title;
        lines[i].values.push(match?.rank ?? null);
      });
    }
    return { dates, lines };
  }
  const change = positions(target?.rows ?? [], prior?.rows ?? [])
    .map((row) => ({ ...row, change: row.change ?? row.rankChange ?? 0 }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 10);
  return {
    tags,
    compare,
    change,
    day: target?.day,
    prior: prior?.day,
    category: selected?.category,
    total: categories.length,
    distribution: distribution(categories).slice(0, 10),
    invalid: buckets.filter((b) => b.invalid).length,
  };
}
