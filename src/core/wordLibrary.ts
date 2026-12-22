import type { Card } from "./cards.ts";
import { match } from "../../vendor/wordLibraryPinyin.mjs";

// Vocabulary is a book-scoped projection. Only custom words own a card.
// Role names, aliases, and settings always follow the source material.
export type WordLibraryEntry = {
  text: string;
  sources: string[];
  custom?: Card;
};

export function wordText(card: Card) {
  if (card.kind !== "词库") return "";
  const title = card.title.trim();
  if (title) return title;
  // Older cards were free-form. A single line without a title can still be
  // used, but never mistake a multiline note for a phrase to insert.
  const note = card.content.trim();
  return !/[\r\n]/.test(note) && Array.from(note).length <= 200 ? note : "";
}
export function listWordLibrary(
  cards: readonly Card[],
  allowed: (card: Card) => boolean = (c) => c.referenceId === undefined,
) {
  const rows = new Map<string, WordLibraryEntry>();
  const visible = cards.filter(
    (c) =>
      !c.removed &&
      (c.kind === "词库" || c.kind === "角色" || c.kind === "设定") &&
      allowed(c),
  );
  function add(value: string, source: string, custom?: Card) {
    const text = value.trim();
    if (!text) return;
    const row: WordLibraryEntry = rows.get(text) ?? { text, sources: [] };
    if (!row.sources.includes(source)) row.sources.push(source);
    if (custom) row.custom = custom;
    rows.set(text, row);
  }
  for (const card of visible)
    if (card.kind === "词库") add(wordText(card), "自定义", card);
  for (const card of visible)
    if (card.kind === "角色") {
      const name = card.title.trim();
      add(name, "角色");
      for (const alias of card.character?.aliases ?? [])
        if (alias.trim() !== name) add(alias, "别名 · " + name);
    }
  for (const card of visible) if (card.kind === "设定") add(card.title, "设定");
  return [...rows.values()];
}
const aliasPrefix = "别名 · ";
export const sourceLabel = (entry: WordLibraryEntry) =>
  [
    ...new Set(
      entry.sources.map((s) => (s.startsWith(aliasPrefix) ? "别名" : s)),
    ),
  ].join(" · ");
export const aliasOwners = (entry: WordLibraryEntry) =>
  entry.sources
    .filter((s) => s.startsWith(aliasPrefix))
    .map((s) => s.slice(aliasPrefix.length))
    .filter(Boolean)
    .join("、");

export function searchWordLibrary(entries: WordLibraryEntry[], query: string) {
  const term = query.trim().toLocaleLowerCase().replace(/\s+/g, "");
  if (!term) return entries;
  const buckets: WordLibraryEntry[][] = [[], [], [], []];
  for (const entry of entries) {
    const text = entry.text.toLocaleLowerCase();
    if (text === term) buckets[0].push(entry);
    else if (text.startsWith(term)) buckets[1].push(entry);
    else if (text.includes(term)) buckets[2].push(entry);
    else if (
      term.length <= 6 * text.length &&
      match(entry.text, term, { precision: "start", continuous: true })
    )
      buckets[3].push(entry);
  }
  return buckets.flat();
}

type Allowed = (card: Card) => boolean;
function checkedCard(cards: Card[], entry: WordLibraryEntry, allowed: Allowed) {
  const card = entry.custom;
  if (
    !card ||
    !cards.includes(card) ||
    !allowed(card) ||
    card.removed ||
    card.kind !== "词库" ||
    wordText(card) !== entry.text
  )
    throw Error("词条不存在，请刷新后重试");
  return card;
}
export function saveCommonWord(
  cards: Card[],
  value: string,
  entry?: WordLibraryEntry,
  allowed: Allowed = () => true,
) {
  const text = value.trim();
  if (!text) throw Error("请输入词条内容");
  if (/[\r\n]/.test(text)) throw Error("词条应为单行文字");
  if (Array.from(text).length > 200)
    throw Error("词条最多 200 个字符，请选择一个词或短语");
  const target = entry ? checkedCard(cards, entry, allowed) : undefined;
  if (
    cards.some(
      (c) =>
        !c.removed &&
        c.kind === "词库" &&
        c !== target &&
        allowed(c) &&
        wordText(c) === text,
    )
  )
    throw Error("词条已存在");
  if (target) {
    target.title = text;
    return target;
  }
  const card: Card = { kind: "词库", title: text, content: "", removed: false };
  cards.push(card);
  return card;
}
export function removeCommonWord(
  cards: Card[],
  entry: WordLibraryEntry,
  allowed: Allowed = () => true,
) {
  // A legacy word card may have a note, links, or an exchange id. Keep it
  // recoverable using the ordinary card recycle bin.
  checkedCard(cards, entry, allowed).removed = true;
}
