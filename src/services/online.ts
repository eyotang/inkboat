import type { Chart, RankingRow } from "../core/charts.ts";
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
        !["string", "number"].includes(typeof r.book_id) ||
        !String(r.book_id).trim() ||
        [r.category2_name, r.category1_name, r.unit].some(
          (v) => v != null && typeof v !== "string",
        ) ||
        (r.number != null && !["number", "string"].includes(typeof r.number)) ||
        typeof r.title !== "string" ||
        typeof r.author !== "string",
    )
  )
    throw Error();
  return rows.map((r) => ({
    id: String(r.book_id).trim(),
    title: r.title,
    author: r.author,
    category: r.category2_name || r.category1_name || "未分类",
    value: String(r.number ?? "") + (r.unit ?? ""),
  }));
}
