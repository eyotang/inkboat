import { releaseUrl } from "../core/release.ts";
import { rankCover } from "../core/rankCover.ts";
import type { Chart, RankingRow } from "../core/charts.ts";
import { rankingRequest, type RankingRequest } from "./rankPage.ts";
export async function qimao(
  girl: boolean,
  page: number,
  chart: Chart = 1,
  input: RankingRequest = fetch,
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
  const rows = await rankingRequest(input, async (request, signal) => {
    const response = await request(url, {
      redirect: "error",
      headers: {
        Accept: "application/json",
        Referer: "https://www.qimao.com/paihang/",
      },
      signal,
    });
    if (!response.ok) throw Error();
    return (
      (await response.json()) as {
        data: { table_data: Record<string, string>[] };
      }
    ).data.table_data;
  });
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
  const optional = (value: unknown) =>
    typeof value === "string" ? value.trim() || undefined : undefined;
  return rows.map((r) => {
    const coverUrl = rankCover("qimao", r.image_link);
    const direction = Number(r.index_change),
      magnitude = Number(r.surge_rank);
    const delta =
      Math.abs(direction) === 1 &&
      Number.isSafeInteger(magnitude) &&
      magnitude > 0
        ? direction * magnitude
        : 0;
    return {
      ...(coverUrl ? { coverUrl } : {}),
      ...(delta ? { rankChange: delta } : {}),
      id: String(r.book_id).trim(),
      title: r.title,
      author: r.author,
      category: r.category2_name || r.category1_name || "未分类",
      value: String(r.number ?? "") + (r.unit ?? ""),
      primary: optional(r.category1_name),
      intro: optional(r.intro),
      status:
        String(r.is_over) === "1"
          ? "已完结"
          : String(r.is_over) === "0"
            ? "连载中"
            : undefined,
      updated: optional(r.update_time),
      chapter: optional(r.latest_chapter_title),
    };
  });
}

export async function upstreamRelease(signal: AbortSignal, request = fetch) {
  const response = await request(
    releaseUrl,
    {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/json" },
      signal,
    },
  );
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let total = 0;
  let content = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        const item = JSON.parse(content + decoder.decode());
        return JSON.stringify({ version: item.version, notes: item.notes ?? "", date: item.date ?? "", nudge: item.nudge });
      }
      total += value.length;
      if (total > 65536) throw Error();
      content += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
