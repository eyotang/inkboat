import { fanqieCover, fanqieThumbs } from "./rankCover.ts";
import { glyphs } from "./fanqieGlyphs.ts";
import type { RankingRow } from "./charts.ts";
import { validateRows } from "./rankHistory.ts";
import { fanqieSource } from "./fanqie.ts";

import { rankText, attribute, rankTokens, voidElements } from "./rankHtml.ts";
function display(raw: string) {
  return rankText(raw).replace(
    /[\ue000-\uf8ff]/g,
    (c) => glyphs[c.charCodeAt(0)] ?? c,
  );
}

type Field =
  | "title"
  | "author"
  | "intro"
  | "value"
  | "status"
  | "updated"
  | "chapter";
const supported = {
  desc: "intro",
  "book-item-count": "value",
  "book-item-footer-status": "status",
  "book-item-footer-time": "updated",
} as const;
type Frame = { tag: string; classes: string[]; capture?: Field };
// The NSH runtime has no DOM. Walk only the public SSR list, ignore scripts
// and never interpret the HTML or open any of the links embedded in it.
export function parseFanqie(html: string, source: string) {
  const scope = fanqieSource(source);
  if (!scope || html.length > 4 * 1024 * 1024)
    throw Error("榜单来源或长度异常");
  const thumbs = fanqieThumbs(html);
  const rows: RankingRow[] = [];
  const stack: Frame[] = [];
  let current: RankingRow | undefined;
  let rankTextValue = "",
    deltaText = "",
    direction = 0;
  let depth = 0;
  const within = (name: string) =>
    stack.some((frame) => frame.classes.includes(name));
  function finish() {
    if (!current) throw Error();
    const row = current;
    current = undefined;
    for (const field of [
      "title",
      "author",
      "intro",
      "value",
      "status",
      "updated",
      "chapter",
    ] as const) {
      if (row[field]) row[field] = display(row[field]!);
    }
    row.chapter = row.chapter?.replace(/^最近更新[：:]\s*/, "");
    const sourceRank = Number(display(rankTextValue));
    if (
      Number.isSafeInteger(sourceRank) &&
      sourceRank > 0 &&
      sourceRank !== rows.length + 1
    )
      row.sourceRank = sourceRank;
    const delta = Number(display(deltaText));
    if (direction && Number.isSafeInteger(delta) && delta > 0)
      row.rankChange = direction * delta;
    if (row.value) row.metricText = row.value;
    row.value = row.value.replace(/\s*(?:人在读|在读|人阅读)$/, "");
    if (!row.id || !row.title || row.title.length > 300 || rows.length >= 500)
      throw Error();
    const thumb = thumbs.get(row.id);
    if (thumb) row.coverUrl = thumb;
    rows.push(row);
  }
  for (const match of rankTokens(html)) {
    const [, end, tagName, attrs, text] = match;
    if (text) {
      if (
        current &&
        within("book-item-index") &&
        stack.some((f) => f.tag === "h1")
      )
        rankTextValue += text;
      if (
        current &&
        within("book-item-index") &&
        stack.some((f) => f.tag === "p")
      )
        deltaText += text;
      const field = stack.at(-1)?.capture;
      if (current && field) current[field] = (current[field] ?? "") + text;
      continue;
    }
    const tag = tagName.toLowerCase();
    if (end) {
      let index = stack.length - 1;
      while (index >= 0 && stack[index].tag !== tag) index--;
      if (index < 0) continue;
      if (current && index < depth) {
        if (index !== depth - 1) throw Error();
        finish();
      }
      stack.length = index;
      continue;
    }
    const classes = attribute(attrs, "class").split(/\s+/);
    if (
      current &&
      within("book-item-index") &&
      stack.some((f) => f.tag === "p")
    ) {
      if (classes.includes("up")) direction = 1;
      else if (classes.includes("down")) direction = -1;
    }
    if (current && tag === "img" && within("book-cover") && !current.coverUrl) {
      const cover = fanqieCover(
        attribute(attrs, "src"),
        attribute(attrs, "data-src") || attribute(attrs, "data-original"),
      );
      if (cover) current.coverUrl = cover;
    }
    if (voidElements.has(tag) || attrs.endsWith("/")) continue;
    const frame: Frame = { tag, classes, capture: stack.at(-1)?.capture };
    if (classes.includes("rank-book-item") && within("muye-rank-book-list")) {
      if (current) throw Error();
      rankTextValue = "";
      deltaText = "";
      direction = 0;
      depth = stack.length + 1;
      current = {
        id: "",
        title: "",
        author: "",
        category: scope.category,
        value: "",
      };
    }
    if (current) {
      for (const name of classes)
        if (Object.hasOwn(supported, name))
          frame.capture = supported[name as keyof typeof supported];
      if (tag === "a") {
        if (within("title")) {
          current.id =
            attribute(attrs, "href").match(
              /^(?:(?:https:)?\/\/fanqienovel\.com)?\/page\/(\d{1,32})(?:[/?#]|$)/,
            )?.[1] ?? "";
          frame.capture = "title";
        } else if (within("author")) frame.capture = "author";
        else if (classes.includes("chapter") && within("book-item-footer-last"))
          frame.capture = "chapter";
      }
    }
    if (stack.length > 192) throw Error();
    stack.push(frame);
  }
  if (
    current ||
    within("muye-rank-book-list") ||
    rows.some((row) => /[\ue000-\uf8ff]/.test(row.title))
  )
    throw Error("榜单页面不完整或存在无法识别的书名");
  validateRows(rows);
  return rows;
}
