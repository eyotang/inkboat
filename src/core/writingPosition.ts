import type { DocumentNode, Library } from "./library.ts";
type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
export type WritingPosition = {
  pos: number;
  scrollTop: number;
  // Older builds used docSize for the plain UTF-16 length.
  docSize: number;
  contentSize?: number;
  updatedAt: string;
};
export type WritingPositionTable = Record<string, WritingPosition>;
export const positionStorageKey = "ew-writing-positions";
export const positionPreferenceKey = "ew-restore-writing-position";
export const positionRetention = 30 * 24 * 60 * 60 * 1000;
export const positionLimit = 384;

// Imported works receive a new localBookId. Neither the prose nor the names
// of the author, work, chapter or volume belong in the settings store.
export function positionKey(
  book: Book,
  c: Chapter,
  fingerprint: (raw: string) => string,
) {
  if (!Number.isSafeInteger(book.localBookId) || book.localBookId < 1) return;
  const index = book.chapters.indexOf(c);
  if (index < 0) return;
  const { source, selector } = chapterSelector(c);
  let count = 0;
  if (source === undefined) {
    for (let i = 0; i < index; i++) {
      const item = book.chapters[i];
      if (
        c.created
          ? c.created === item.created
          : !item.created && item.title === c.title && item.volume === c.volume
      )
        count++;
    }
  }
  return (
    book.localBookId + ":" + fingerprint(JSON.stringify([...selector, count]))
  );
}

function chapterSelector(c: Chapter) {
  const source = (
    c as Chapter & { legacy?: { chapter?: { id?: number | string } } }
  ).legacy?.chapter?.id;
  const selector =
    source !== undefined
      ? ["id", String(source)]
      : c.created
        ? ["created", c.created]
        : ["title", c.volume, c.title];
  return { source, selector };
}

// A chapter may have moved since the last playback. Preserve the existing
// occurrence numbering even when old imported chapters share a timestamp.
export function findPositionIndex(
  book: Book,
  key: string,
  hint: number,
  fingerprint: (raw: string) => string,
) {
  const at = book.chapters[hint];
  if (at && positionKey(book, at, fingerprint) === key) return hint;
  for (const [index, candidate] of chapterPositionKeys(book, fingerprint))
    if (candidate === key) return index;
  return -1;
}

// Batch exports must count duplicate selectors only once per book.
export function* chapterPositionKeys(
  book: Book,
  fingerprint: (raw: string) => string,
) {
  const seen = new Map<string, number>();
  for (const [index, c] of book.chapters.entries()) {
    const { source, selector } = chapterSelector(c);
    const occurrence = JSON.stringify(
      c.created ? [c.created] : [c.volume, c.title],
    );
    const count = seen.get(occurrence) ?? 0;
    seen.set(occurrence, count + 1);
    const hash = fingerprint(
      JSON.stringify([...selector, source === undefined ? count : 0]),
    );
    yield [index, book.localBookId + ":" + hash] as const;
  }
}

const integer = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
export function positionTable(
  raw: string | null,
  now = Date.now(),
): WritingPositionTable {
  try {
    const source = JSON.parse(raw ?? "{}");
    if (!source || typeof source !== "object" || Array.isArray(source))
      return {};
    const rows: [string, WritingPosition][] = [];
    for (const [key, value] of Object.entries(source as WritingPositionTable)) {
      if (!/^[1-9]\d{0,15}:[a-f0-9]{64}$/.test(key) || !value) continue;
      const { pos, scrollTop, docSize, contentSize, updatedAt } = value;
      if (
        !integer(pos) ||
        !integer(scrollTop) ||
        !integer(docSize) ||
        (contentSize !== undefined && !integer(contentSize)) ||
        pos > docSize ||
        typeof updatedAt !== "string"
      )
        continue;
      const time = Date.parse(updatedAt);
      if (
        !Number.isFinite(time) ||
        time > now + 60000 ||
        now - time > positionRetention
      )
        continue;
      rows.push([
        key,
        {
          pos,
          scrollTop,
          docSize,
          ...(contentSize === undefined ? {} : { contentSize }),
          updatedAt: new Date(time).toISOString(),
        },
      ]);
    }
    return Object.fromEntries(
      rows
        .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
        .slice(0, positionLimit),
    );
  } catch {
    return {};
  }
}
const clamp = (n: number) =>
  Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
// ProseMirror counts both boundaries of every non-leaf node. Hard breaks
// count once, while an Enter between paragraphs adds two boundary tokens.
export function positionContentSize(body: string, doc?: DocumentNode | null) {
  function size(node: DocumentNode): number {
    if (node.type === "text") return node.text?.length ?? 0;
    if (
      node.type === "hardBreak" ||
      node.type === "horizontalRule" ||
      node.type === "image"
    )
      return 1;
    let n = node.type === "doc" ? 0 : 2;
    for (const child of node.content ?? []) n += size(child);
    return n;
  }
  if (doc?.type === "doc" && doc.content?.length) return size(doc);
  let n = body.length + 2;
  for (let at = body.indexOf("\n"); at !== -1; at = body.indexOf("\n", at + 1))
    n++;
  return n;
}

export function savePosition(
  text: string,
  pos: number,
  scrollTop: number,
  now = Date.now(),
  doc?: DocumentNode | null,
): WritingPosition {
  return {
    pos: Math.min(text.length, clamp(pos)),
    scrollTop: clamp(scrollTop),
    docSize: text.length,
    contentSize: positionContentSize(text, doc),
    updatedAt: new Date(now).toISOString(),
  };
}
export function positionDrifted(previous: number, current: number) {
  return Math.abs(previous - current) > Math.max(200, previous * 0.2);
}
export function restorePosition(
  record: WritingPosition,
  body: string,
  doc?: DocumentNode | null,
) {
  const previous = record.contentSize ?? record.docSize;
  const current =
    record.contentSize === undefined
      ? body.length
      : positionContentSize(body, doc);
  const drifted = positionDrifted(previous, current);
  // Offsets here are plain UTF-16. The rich editor translates them on attach.
  let pos = drifted ? body.length : Math.min(record.pos, body.length);
  if (
    pos > 0 &&
    pos < body.length &&
    /[\ud800-\udbff]/.test(body[pos - 1]) &&
    /[\udc00-\udfff]/.test(body[pos])
  )
    pos--;
  return { pos, scrollTop: drifted ? 0 : record.scrollTop, drifted };
}
