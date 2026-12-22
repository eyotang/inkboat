export const charts = { 1: "大热榜", 2: "新书榜", 4: "收藏榜" };
export type Chart = keyof typeof charts;
export type RankingRow = {
  id: string;
  title: string;
  author: string;
  category: string;
  value: string;
  coverUrl?: string;
  bookHost?: string;
  missingBookId?: boolean;
  metricText?: string;
  rankChange?: number;
  sourceRank?: number;
  primary?: string;
  sourceCategory?: string;
  mainCategory?: string;
  subCategory?: string;
  intro?: string;
  status?: string;
  updated?: string;
  chapter?: string;
};
export function heat(value: string) {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*([万亿]?)$/);
  if (!match) return null;
  const n = Math.round(
    Number(match[1]) *
      (match[2] === "亿" ? 100000000 : match[2] === "万" ? 10000 : 1),
  );
  return Number.isSafeInteger(n) ? n : null;
}

export function rankBookId(bookId: unknown, bookUrl: unknown) {
  return (
    String(bookId || "").trim() ||
    String(bookUrl || "").match(/\/(?:page|book|shuku)\/(\d+)/)?.[1] ||
    ""
  );
}
export function rankMetric(n: number | null) {
  if (n === null) return "0";
  if (n >= 100000000) return (n / 100000000).toFixed(1) + "亿";
  if (n >= 10000) return (n / 10000).toFixed(1) + "万";
  return String(n);
}
export function metricDelta(n: number | null) {
  if (n === null || !Number.isFinite(n)) return "";
  if (!n) return "—";
  return (n > 0 ? "↑" : "↓") + rankMetric(Math.abs(n));
}

// Compare book IDs before filtering. A row keeps its original place even in a one-result search.
export function positions(rows: RankingRow[], previous: RankingRow[]) {
  const prior = new Map(
    previous.map((r, i) => [r.id, { rank: r.sourceRank ?? i + 1, row: r }]),
  );
  return rows.map((row, i) => {
    const before = prior.get(row.id),
      rank = row.sourceRank ?? i + 1;
    const currentHeat = heat(row.value),
      oldHeat = before && heat(before.row.value);
    return {
      ...row,
      rank,
      before: before?.rank,
      change: before ? before.rank - rank : null,
      incoming: !!previous.length && !before,
      heatChange:
        currentHeat != null && oldHeat != null ? currentHeat - oldHeat : null,
    };
  });
}
export function distribution(rows: RankingRow[], primary = true) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const name = primary
      ? (row.sourceCategory ?? (row.primary || row.category)) || "未分类"
      : row.category;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      percent: Math.round((count * 1000) / rows.length) / 10,
    }));
}

export function rankTrends(
  samples: { day: string; rows: RankingRow[] }[],
  end: string,
  days: number,
  ids: string[],
) {
  const start = Date.parse(end) - (days - 1) * 86400000;
  const range = samples
    .filter((s) => s.day <= end && Date.parse(s.day) >= start)
    .sort((a, b) => a.day.localeCompare(b.day));
  const series = new Map<string, number[]>();
  for (const [i, sample] of range.entries()) {
    for (const entry of distribution(sample.rows, false)) {
      const values =
        series.get(entry.name) ?? Array<number>(range.length).fill(0);
      values[i] = entry.count;
      series.set(entry.name, values);
    }
  }
  const tags = [...series]
    .map(([name, values]) => ({
      name,
      values,
      total: values.reduce((sum, n) => sum + n, 0),
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);
  const books = ids.map((id) => ({
    id,
    values: range.map(
      (sample) => sample.rows.findIndex((row) => row.id === id) + 1 || null,
    ),
  }));
  return { dates: range.map((s) => s.day), tags, books };
}
export function summarize(
  rows: RankingRow[],
  previous: RankingRow[],
  combined = false,
) {
  const categories = new Map<string, number>();
  const list = rows.map((r, i) => {
    categories.set(r.category, (categories.get(r.category) ?? 0) + 1);
    const before = previous.findIndex((item) => item.id === r.id);
    const change = !previous.length
      ? ""
      : before < 0
        ? combined
          ? "新入样本"
          : "新入本页"
        : before > i
          ? "↑" + (before - i)
          : before < i
            ? "↓" + (i - before)
            : "—";
    return [i + 1, r.title, r.author, r.value, change].join("  ");
  });
  const top = [...categories]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, n]) => name + " " + n)
    .join(" · ");
  return (
    (combined ? "前五页分类 · " : "本页分类 · ") +
    top +
    "\n" +
    (previous.length
      ? combined
        ? "同榜前五页去重序号变化\n"
        : "对比上次读取的同榜同页\n"
      : "") +
    list.join("\n")
  );
}
export const csvLimit = 1000;
export function rankCsv(rows: ReturnType<typeof positions>, all = false) {
  function cell(value: string | number) {
    // Keep signed rank deltas numeric. Guard untrusted site text against formulas.
    if (typeof value === "number") return String(value);
    const safe = /^\s*[+=@-]/.test(value) ? "'" + value : value;
    return /[",\r\n]/.test(safe)
      ? '"' + safe.replaceAll('"', '""') + '"'
      : safe;
  }
  return [
    "\ufeff名次,书名,作者,分类,状态,指标,名次变动,最新章节",
    ...rows
      .slice(0, csvLimit)
      .map((r) =>
        [
          r.rank,
          r.title,
          r.author,
          r.sourceCategory ?? (r.primary || r.category),
          r.status ?? "",
          r.metricText ?? r.value,
          (all ? null : r.change) ?? r.rankChange ?? 0,
          r.chapter ?? "",
        ]
          .map(cell)
          .join(","),
      ),
  ].join("\n");
}
export function rankBrief(
  title: string,
  rows: RankingRow[],
  combined = false,
  ranks?: number[],
) {
  return JSON.stringify({
    榜单: title,
    条目: rows.map(({ title, category, value }, index) => ({
      [combined ? "汇总序号" : "本页序号"]: ranks?.[index] ?? index + 1,
      书名: title,
      分类: category,
      指标: value,
    })),
  });
}
