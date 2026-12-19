import type { Card } from "./cards.ts";
import type { Library } from "./library.ts";
type Book = Library["books"][number];
type Legacy = { legacy?: { book?: { id?: unknown; payload?: string } } };
export function sourceBook(book: Book) {
  const record = (book as Book & Legacy).legacy?.book;
  if (!record || record.id == null) return "";
  try {
    const id = String(record.id);
    return id && String(JSON.parse(record.payload ?? "{}").id) === id ? id : "";
  } catch {
    return "";
  }
}
export const groupOf = (card: Card) =>
  card.character?.group ?? card.world?.group ?? "";
export function binding(book: Book, card: Card) {
  return JSON.stringify([
    book.archive?.source,
    sourceBook(book),
    card.kind,
    card.referenceId,
    groupOf(card),
  ]);
}
export function checkReferences(book: Book, original: Book) {
  if (
    !sourceBook(book) ||
    sourceBook(book) !== sourceBook(original) ||
    book.archive?.source !== original.archive?.source
  )
    throw Error("作品编号不符");
  const rows = new Map(
    original.cards.map((c) => [c.kind + "/" + c.referenceId, c]),
  );
  const seen = new Set<string>();
  for (const card of book.cards) {
    if (card.referenceId === undefined) continue;
    const key = card.kind + "/" + card.referenceId;
    const prior = rows.get(key);
    if (!prior || seen.has(key)) throw Error("卡片编号不符或重复");
    seen.add(key);
    if (
      groupOf(card) !== groupOf(prior) &&
      card.reviewedGroup !== binding(book, card)
    )
      throw Error("分组与原包不符");
  }
}
