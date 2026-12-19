export const charts = { 1: "大热榜", 2: "新书榜", 4: "收藏榜" };
export type Chart = keyof typeof charts;
export type RankingRow = {
  id: string;
  title: string;
  author: string;
  category: string;
  value: string;
};
export async function qimao(
  girl: boolean,
  page: number,
  chart: Chart = 1,
  request = fetch,
): Promise<RankingRow[]> {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 5 ||
    ![1, 2, 4].includes(chart)
  )
    throw Error();
  const url =
    "https://www.qimao.com/qimaoapi/api/rank/book-list?is_girl=" +
    (girl ? 1 : 0) +
    "&rank_type=" +
    chart +
    "&date_type=1&date=&page=" +
    page;
  const response = await request(url, {
    redirect: "error",
    headers: {
      Accept: "application/json",
      Referer: "https://www.qimao.com/paihang/",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error();
  const rows = (
    (await response.json()) as {
      data: { table_data: Record<string, string>[] };
    }
  ).data.table_data;
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (r) =>
        !r.book_id ||
        typeof r.title !== "string" ||
        typeof r.author !== "string",
    )
  )
    throw Error();
  return rows.map((r) => ({
    id: String(r.book_id),
    title: r.title,
    author: r.author,
    category: r.category2_name || r.category1_name || "未分类",
    value: String(r.number ?? "") + (r.unit ?? ""),
  }));
}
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
