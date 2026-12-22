import type { DocumentNode, Library } from "../core/library.ts";
import { plainSpan, richSpan } from "../core/textBlocks.ts";
import {
  positionStorageKey,
  chapterPositionKeys,
  positionContentSize,
  positionDrifted,
  restorePosition,
  savePosition,
  positionTable,
  type WritingPositionTable,
} from "../core/writingPosition.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
type Settings = Record<string, string>;
type Fingerprint = (raw: string) => string;
const uiKey = "ew-ui-preferences";
function object(value: unknown): value is Record<string, any> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function parse(raw?: string) {
  if (raw === undefined) return {};
  try {
    const value = JSON.parse(raw);
    if (object(value)) return value;
  } catch {}
  return null;
}
export function positionSettings(settings: Settings) {
  const enabled = parse(settings[uiKey])?.restoreWritingPosition;
  return {
    ...(typeof enabled === "boolean"
      ? { restoreWritingPosition: enabled }
      : {}),
    ...(settings[positionStorageKey]
      ? { archivePositions: settings[positionStorageKey] }
      : {}),
  };
}
function document(c: Chapter): DocumentNode {
  return c.formatted?.body === c.body
    ? c.formatted.doc
    : {
        type: "doc",
        content: c.body.split("\n").map((text) => ({
          type: "paragraph",
          content: text ? [{ type: "text", text }] : [],
        })),
      };
}
const valid = (n: unknown): n is number =>
  Number.isSafeInteger(n) && Number(n) >= 0;
// Called after appendLibrary has assigned local identities. Source IDs are
// meaningful only within this batch, even for two copies of the same ZIP.
export function importedPositions(
  raw: string,
  books: Book[],
  fingerprint: Fingerprint,
  now = Date.now(),
) {
  const source = parse(raw);
  const rows: WritingPositionTable = {};
  if (!source) return rows;
  for (const book of books) {
    const id = (book as Book & { legacy?: { book?: { id?: number } } }).legacy
      ?.book?.id;
    if (id == null || !object(source[id])) continue;
    for (const [i, key] of chapterPositionKeys(book, fingerprint)) {
      const chapter = book.chapters[i];
      const cid = (
        chapter as Chapter & { legacy?: { chapter?: { id?: number } } }
      ).legacy?.chapter?.id;
      if (cid == null) continue;
      const r = source[id][cid];
      if (
        !object(r) ||
        !valid(r.pos) ||
        !valid(r.docSize) ||
        !valid(r.scrollTop) ||
        typeof r.updatedAt !== "string"
      )
        continue;
      const time = Date.parse(r.updatedAt);
      if (!Number.isFinite(time)) continue;

      const doc = document(chapter),
        body = chapter.body,
        size = positionContentSize(body, doc);
      const drifted = positionDrifted(r.docSize, size);
      const at = Math.max(1, Math.min(r.pos, size - 1));
      const pos = drifted
        ? body.length
        : plainSpan(doc, body, { type: "text", anchor: at, head: at }, true)
            ?.start;
      if (pos !== undefined)
        rows[key] = savePosition(
          body,
          pos,
          drifted ? 0 : r.scrollTop,
          time,
          doc,
        );
    }
  }
  return positionTable(JSON.stringify(rows), now);
}
export type PositionSnapshot = {
  enabled: boolean;
  rows: WritingPositionTable;
  fingerprint: Fingerprint;
};
export function positionWriter(
  settings: Settings,
  snapshot?: PositionSnapshot,
) {
  const source = parse(settings[positionStorageKey]);
  let changed = false;
  let current: Book | undefined;
  const matches = new Map<Chapter, WritingPositionTable[string]>();
  const owners = new Set(
    Object.keys(snapshot?.rows ?? {}).map((k) => Number(k.split(":")[0])),
  );
  return {
    save(
      book: Book,
      c: Chapter,
      id: string,
      cid: number | string,
      doc: DocumentNode,
    ) {
      if (!source || !snapshot || !owners.has(book.localBookId)) return;
      if (current !== book) {
        matches.clear();
        current = book;
        for (const [i, key] of chapterPositionKeys(
          book,
          snapshot.fingerprint,
        )) {
          const entry = snapshot.rows[key];
          if (entry) matches.set(book.chapters[i], entry);
        }
      }
      const row = matches.get(c);
      if (!row) return;
      const { pos, scrollTop } = restorePosition(row, c.body, doc);
      const caret = richSpan(doc, c.body, pos, pos, true);
      if (!caret) return;
      const chapters = (source[id] ??= {});
      if (!object(chapters)) return;
      chapters[cid] = {
        ...(object(chapters[cid]) ? chapters[cid] : {}),
        pos: caret.from,
        scrollTop,
        docSize: positionContentSize(c.body, doc),
        updatedAt: row.updatedAt,
      };
      changed = true;
    },
    finish(complete: boolean) {
      if (changed) settings[positionStorageKey] = JSON.stringify(source);
      const ui = parse(settings[uiKey]);
      if (
        snapshot &&
        ui &&
        (complete ||
          ui.restoreWritingPosition !== undefined ||
          !snapshot.enabled) &&
        ui.restoreWritingPosition !== snapshot.enabled
      ) {
        settings[uiKey] = JSON.stringify({
          ...ui,
          restoreWritingPosition: snapshot.enabled,
        });
        changed = true;
      }
      return changed;
    },
  };
}
