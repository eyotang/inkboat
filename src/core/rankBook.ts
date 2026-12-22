import type { RankingRow } from "./charts.ts";
import type { RankingMatch } from "./rankingCatalog.ts";

type Scope = Pick<RankingMatch["board"], "platform" | "girl">;
export const bookHosts = [
  "fanqienovel.com",
  "www.qimao.com",
  "www.qidian.com",
  "www.qdmm.com",
] as const;
export const bookWindowSize = {
  defaultSize: { width: 1100, height: 800 },
  minSize: { width: 900, height: 640 },
};
export function publicLink(board: Scope, id: string, host?: string) {
  if (!/^\d{1,32}$/.test(id)) return null;
  if (board.platform === "fanqie")
    return "https://" + bookHosts[0] + "/page/" + id;
  if (board.platform === "qimao")
    return "https://" + bookHosts[1] + "/shuku/" + id + "/";
  const origin =
    host === bookHosts[2] || host === bookHosts[3]
      ? host
      : board.girl
        ? bookHosts[3]
        : bookHosts[2];
  return "https://" + origin + "/book/" + id + "/";
}
// Absolute title links can cross between Qidian's two domains. Only retain
// the domain when the path identifies the same book. Never replay a query.
export function qidianBookHost(href: string, id: string) {
  const link = href.match(
    /^(?:https?:)?\/\/(www\.(?:qidian|qdmm)\.com)\/book\/(\d{1,32})(?:[/?#]|$)/,
  );
  return link?.[2] === id ? link[1] : undefined;
}
export function bookWindowTitle(name: string) {
  return Array.from(name.trim()).slice(0, 60).join("").trim() || "网页查看";
}
export function rankBookTarget(scope: Scope, row: RankingRow) {
  const url = !row.missingBookId && publicLink(scope, row.id, row.bookHost);
  if (!url) return null;
  const host = url.split("/")[2];
  const hosts = scope.platform === "qidian" ? bookHosts.slice(2) : [host];
  return {
    url,
    hosts,
    title: bookWindowTitle(row.title),
    key: "rank-book-" + host + "-" + row.id,
  };
}
export type RankBookTarget = NonNullable<ReturnType<typeof rankBookTarget>>;
