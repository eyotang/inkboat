export const charts = { 1: "大热榜", 2: "新书榜", 4: "收藏榜" };
export type Chart = keyof typeof charts;
export type RankingRow = {
  id: string;
  title: string;
  author: string;
  category: string;
  value: string;
};
export function summarize(rows: RankingRow[], previous: RankingRow[]) {
  const categories = new Map<string, number>();
  const list = rows.map((r, i) => {
    categories.set(r.category, (categories.get(r.category) ?? 0) + 1);
    const before = previous.findIndex((item) => item.id === r.id);
    const change = !previous.length
      ? ""
      : before < 0
        ? "新入本页"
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
    "本页分类 · " +
    top +
    "\n" +
    (previous.length ? "对比上次读取的同榜同页\n" : "") +
    list.join("\n")
  );
}
export function rankCsv(rows: RankingRow[]) {
  const cell = (s: string) =>
    '"' + (/^[\s]*[+=@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
  return (
    "\ufeff本页序号,书名,作者,分类,指标\r\n" +
    rows
      .map((r, i) =>
        [String(i + 1), r.title, r.author, r.category, r.value]
          .map(cell)
          .join(","),
      )
      .join("\r\n")
  );
}
export function rankBrief(title: string, rows: RankingRow[]) {
  return JSON.stringify({
    榜单: title,
    条目: rows.map(({ title, category, value }, index) => ({
      本页序号: index + 1,
      书名: title,
      分类: category,
      指标: value,
    })),
  });
}
