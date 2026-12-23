import { rankCover } from "./rankCover.ts";
import { qidianBookHost } from "./rankBook.ts";
import type { RankingRow } from "./charts.ts";
import { validateRows } from "./rankHistory.ts";
import { qidianSource } from "./qidian.ts";
import { attribute, rankText, rankTokens, voidElements } from "./rankHtml.ts";

type Field =
  | "title"
  | "author"
  | "primary"
  | "category"
  | "intro"
  | "status"
  | "value"
  | "chapter"
  | "updated";
type Frame = { tag: string; classes: string[]; root: boolean; capture?: Field };
const bookPath =
  /^(?:(?:https?:)?\/\/www\.(?:qidian|qdmm)\.com)?\/book\/(\d{1,32})(?:[/?#]|$)/;

// Match the public book list (the reference implementation src/utils/local-rank-qidian.ts).
// A challenge or a partial page is not a snapshot. Unknown glyphs never
// turn into made-up ticket counts, and the parser never loads fonts.
export function parseQidian(html: string, code: string) {
  const scope = qidianSource(code);
  if (!scope) throw Error("未知起点榜单");
  const stack: Frame[] = [],
    rows: RankingRow[] = [];
  const within = (name: string) => stack.some((f) => f.classes.includes(name));
  const root = () => stack.some((f) => f.root);
  let row: RankingRow | undefined;
  let depth = 0,
    authorLink = 0;
  function finish(book: RankingRow) {
    for (const field of [
      "title",
      "author",
      "primary",
      "category",
      "intro",
      "status",
      "value",
      "chapter",
      "updated",
    ] as const) {
      if (book[field]) book[field] = rankText(book[field]!);
    }
    if (
      !book.id ||
      !book.title ||
      book.title.length > 300 ||
      rows.length >= 100 ||
      /[\ue000-\uf8ff]/.test(book.title)
    )
      throw Error();
    book.category ||= book.primary || "未分类";
    if (book.chapter)
      book.chapter = book.chapter.replace(/^最新更新[：:\s]*/, "");
    const value = book.value.replace(/\s*月票$/, "");
    book.value =
      scope?.kind === "yuepiao" &&
      /^(?:\d{1,3}(?:,\d{3})+|\d{1,15})(?:\.\d+)?[万亿]?$/.test(value)
        ? value.replaceAll(",", "")
        : "";
    rows.push(book);
  }
  for (const [, end, tagName, attrs, text] of rankTokens(html)) {
    if (text) {
      const field = stack.at(-1)?.capture;
      if (row && field) row[field] = (row[field] ?? "") + text;
      continue;
    }
    const tag = tagName.toLowerCase();
    if (end) {
      let i = stack.length - 1;
      while (i >= 0 && stack[i].tag !== tag) i--;
      if (i < 0) continue;
      if (row && i < depth) {
        if (i !== depth - 1) throw Error();
        finish(row);
        row = undefined;
      }
      stack.length = i;
      continue;
    }
    if (row && tag === "img" && within("book-img-box") && !row.coverUrl) {
      const cover = rankCover("qidian", attribute(attrs, "src"));
      if (cover) row.coverUrl = cover;
    }
    if (voidElements.has(tag) || attrs.endsWith("/")) continue;
    if (stack.length > 192) throw Error();
    const classes = attribute(attrs, "class").split(/\s+/);
    const frame: Frame = {
      tag,
      classes,
      root: attribute(attrs, "id") === "rank-view-list",
      capture: stack.at(-1)?.capture,
    };
    if (
      tag === "li" &&
      root() &&
      within("book-img-text") &&
      stack.at(-1)?.tag === "ul"
    ) {
      if (row) throw Error();
      row = { id: "", title: "", author: "", category: "", value: "" };
      depth = stack.length + 1;
      authorLink = 0;
    }
    if (row) {
      if (
        tag === "a" &&
        (within("book-img-box") ||
          (within("book-mid-info") && stack.at(-1)?.tag === "h2"))
      ) {
        const href = attribute(attrs, "href");
        const id = bookPath.exec(href)?.[1],
          listed = attribute(attrs, "data-bid");
        if (
          (href && !id) ||
          (listed && listed !== id && !!id) ||
          (row.id && id && row.id !== id)
        )
          throw Error();
        if (id) row.id = id;
        if (within("book-mid-info")) {
          frame.capture = "title";
          const host = qidianBookHost(href, row.id);
          if (host) row.bookHost = host;
        }
      }
      if (within("book-mid-info")) {
        if (within("author") && tag === "a")
          frame.capture = (["author", "primary", "category"] as const)[
            authorLink++
          ];
        if (within("author") && tag === "span" && !frame.capture) {
          row.status = "";
          frame.capture = "status";
        }
        if (classes.includes("intro")) frame.capture = "intro";
        if (within("update") && tag === "a") frame.capture = "chapter";
        if (within("update") && tag === "span" && !frame.capture)
          frame.capture = "updated";
      }
      if (within("book-right-info") && classes.includes("total"))
        frame.capture = "value";
    }
    stack.push(frame);
  }
  if (row || root()) throw Error("起点页面不完整");
  validateRows(rows);
  return rows;
}
