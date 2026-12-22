import type { RankingMatch } from "./rankingCatalog.ts";
type Site = RankingMatch["board"]["platform"];
const origins = {
  fanqie: /^(?:[a-z0-9-]+\.)+fqnovelpic\.com$/,
  qidian:
    /^(?:bookcover\.yuewen\.com|bookcover\.qidian\.com|qidian\.qpic\.cn)$/,
  qimao: /^(?:(?:[a-z0-9-]+\.)+wtzw\.com|img\.qimao\.com)$/,
};
// URLs from HTML or backups never get to choose protocols, ports or credentials.
export function rankCover(site: Site, input: unknown) {
  if (typeof input !== "string" || input.length > 2048) return;
  const clean = input.trim().replaceAll("&amp;", "&");
  const parts = clean.match(/^(?:https?:)?\/\/([a-z0-9.-]+)(\/[^\s\\#]+)$/i);
  if (!parts) return;
  const host = parts[1].toLowerCase();
  if (!origins[site].test(host)) return;
  return "https://" + host + parts[2];
}
export function fanqieCover(src: string, lazy: string) {
  const images = [src, lazy].map((url) => rankCover("fanqie", url));
  return (
    images.find((url) => url?.includes("/novel-pic/")) ??
    images.find((url) => url && !url.includes("novel-static")) ??
    images.find(Boolean)
  );
}
// Scan only the assigned JSON value. Braces inside quoted titles and trailing
// JavaScript cannot terminate or extend the object passed to JSON.parse.
export function fanqieThumbs(html: string) {
  const covers = new Map<string, string>();
  const match = /window\.__INITIAL_STATE__\s*=\s*(?=\{)/.exec(html);
  if (!match) return covers;
  const start = match.index + match[0].length;
  let quoted = false,
    depth = 0;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quoted && ch === "\\") {
      i++;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === "{") depth++;
    if (ch !== "}" || --depth !== 0) continue;
    try {
      const books = JSON.parse(html.slice(start, i + 1))?.rank?.book_list;
      if (Array.isArray(books))
        for (const book of books) {
          const id = String(book?.bookId ?? "").trim(),
            raw = book?.thumbUri;
          if (!/^\d{1,32}$/.test(id) || typeof raw !== "string") continue;
          const url = rankCover(
            "fanqie",
            "//" + raw.trim().replace(/^(?:https?:)?\/\//, ""),
          );
          if (url) covers.set(id, url);
        }
    } catch {
      /* The list's img attributes remain usable. */
    }
    break;
  }
  return covers;
}
