export async function qimao(girl: boolean, page: number) {
  if (!Number.isInteger(page) || page < 1 || page > 5) throw Error();
  const url =
    "https://www.qimao.com/qimaoapi/api/rank/book-list?is_girl=" +
    (girl ? 1 : 0) +
    "&rank_type=1&date_type=1&date=&page=" +
    page;
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      Referer: "https://www.qimao.com/paihang/",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error();
  const rows = (
    (await response.json()) as {
      data: { table_data: { title: string; author: string }[] };
    }
  ).data.table_data;
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (r) => typeof r.title !== "string" || typeof r.author !== "string",
    )
  )
    throw Error();
  return rows.map((r) => r.title + " · " + r.author).join("\n");
}
