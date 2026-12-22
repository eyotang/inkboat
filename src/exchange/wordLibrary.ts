import type { Card } from "../core/cards.ts";
import { wordText } from "../core/wordLibrary.ts";
type RecordData = Record<string, unknown>;
type Row = RecordData & { id: number; text: string };
type Local = Card & { singleBookRow?: number };
function rows(doc: RecordData, owner: string) {
  const entries = doc.commonWords;
  if (entries === undefined) return [];
  if (!Array.isArray(entries)) throw Error("本书词库格式异常");
  const ids = new Set<number>();
  for (const row of entries) {
    if (
      !row ||
      !Number.isSafeInteger(row.id) ||
      ids.has(row.id) ||
      typeof row.text !== "string" ||
      !row.text.trim() ||
      /[\r\n]/.test(row.text) ||
      Array.from(row.text.trim()).length > 200 ||
      (row.bookId != null && String(row.bookId) !== owner)
    )
      throw Error("词条编号、内容或作品归属异常");
    ids.add(row.id);
  }
  return entries as Row[];
}
export function readWords(doc: RecordData, owner: string): Card[] {
  return rows(doc, owner).map((row) => ({
    kind: "词库",
    title: row.text,
    content: "",
    removed: false,
    referenceId: row.id,
  }));
}
export function writeWords(
  doc: RecordData,
  owner: string,
  cards: Card[],
  original: boolean,
  allocate: () => number,
) {
  const words = cards.filter((c) => c.kind === "词库");
  if (!words.length) return false;
  const old = rows(doc, owner);
  const prior = new Map(old.map((row) => [row.id, row]));
  const bound = new Set<number>(),
    result: Row[] = [];
  for (const word of words) {
    const id = original ? word.referenceId : undefined;
    const previous = id === undefined ? undefined : prior.get(id);
    if (id !== undefined) {
      if (!previous || bound.has(id)) throw Error("词条归属或编号冲突");
      bound.add(id);
    }
    if (word.removed) continue;
    const text = wordText(word);
    if (!text && !previous) continue;
    if (!text || /[\r\n]/.test(text) || Array.from(text).length > 200)
      throw Error("词条须为不超过 200 个字符的单行文字");
    result.push(
      previous
        ? previous.text.trim() === text
          ? previous
          : { ...previous, text }
        : { id: allocate(), text },
    );
  }
  // Archives imported before vocabulary support have no mapping. Never
  // discard a source row for which the library has no editable counterpart.
  const missing = old.filter((row) => !bound.has(row.id));
  if (missing.length) result.unshift(...missing);
  if (JSON.stringify(old) === JSON.stringify(result)) return false;
  doc.commonWords = result;
  return true;
}
// A portable book has no source archive. Keep a local row link on its extra
// card only, so repeated exports edit that word without creating new rows.
export function linkPortableWords(cards: Local[], projected: Local[]) {
  const byName = new Map<string, number[]>();
  for (const c of projected)
    if (c.kind === "词库" && c.singleBookRow !== undefined) {
      const text = wordText(c);
      if (!byName.has(text)) byName.set(text, []);
      byName.get(text)!.push(c.singleBookRow);
    }
  for (const c of cards)
    if (c.kind === "词库") {
      const next = c.removed ? undefined : byName.get(wordText(c))?.shift();
      if (next === undefined) delete c.singleBookRow;
      else c.singleBookRow = next;
    }
}
export function mergePortableWords(cards: Local[], projected: Local[]) {
  const links = new Set(
    cards.filter((c) => c.kind === "词库").map((c) => c.singleBookRow),
  );
  for (const word of projected)
    if (word.kind === "词库" && !links.has(word.singleBookRow)) {
      const old = cards.find(
        (c) =>
          c.kind === "词库" &&
          !c.removed &&
          c.singleBookRow === undefined &&
          wordText(c) === wordText(word),
      );
      if (old) old.singleBookRow = word.singleBookRow;
      else cards.push(word);
    }
}
