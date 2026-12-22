import { tagOf, type Card } from "./cards.ts";
import type { Library } from "./library.ts";

// New notes belong to the library. Keep legacy cards on their original
// books so book-local drafts, bindings and exports retain their identities.
export const inspirationCards = (data: Library) => [
  ...data.books.flatMap((book) =>
    book.cards.filter((card) => card.kind === "灵感"),
  ),
  ...data.inspirations,
];
export const recentInspirations = (data: Library) =>
  inspirationCards(data)
    .filter((card) => !card.removed)
    .reverse()
    .sort((a, b) => (b.sparkUpdated ?? 0) - (a.sparkUpdated ?? 0));

export function parseNote(text: string) {
  const normalized = text.replace(/\u00a0/g, " ");
  const token = normalized.match(/(^|\s)#([^\s#]+)/u);
  const tag = token?.[2] ?? "";
  const content = token
    ? normalized.replace(token[0], token[1]).replace(/\s+/gu, " ").trim()
    : normalized.trim();
  const label = "#" + tag;
  const value =
    !tag || content === label || content.startsWith(label + " ")
      ? content
      : label + (content ? " " + content : "");
  return { tag, content, value };
}

export function newInspiration(content: string): Card {
  return {
    kind: "灵感",
    title: Array.from(content).slice(0, 22).join(""),
    content,
    tag: tagOf(content),
    removed: false,
    sparkUpdated: Date.now(),
  };
}

export function reviseInspiration(card: Card, value: string) {
  if (card.title === Array.from(card.content).slice(0, 22).join(""))
    card.title = Array.from(value).slice(0, 22).join("");
  card.content = value;
  card.tag = tagOf(value);
  card.sparkUpdated = Date.now();
}

export function tagTrigger(text: string, start: number, end: number) {
  if (start !== end || start < 1 || start > text.length) return null;
  const match = text.slice(0, start).match(/(?:^|\s)#([^\s#]*)$/u);
  if (!match) return null;
  const from = start - match[1].length - 1;
  if (tagOf(text.slice(0, from)) || tagOf(text.slice(start))) return null;
  return { from, to: start, query: match[1] };
}
