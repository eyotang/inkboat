import { type Library, volumeOrder } from "../core/library.ts";
import { restoreName, restoreSection } from "../core/sections.ts";
import { readTransfer } from "./legacy.ts";
import { matchesVersion } from "./versionOwner.ts";
import { importedHistory } from "./chapterVersions.ts";
type Book = Library["books"][number];
type Row = Record<string, any>;
type Source = { legacy: { volumes: Row[] } };

// Only surface soft-deleted drafts with an unambiguous owner. Conflicting or
// missing drafts remain in the untouched archive and are never guessed.
export function importRemovedSections(
  item: Book,
  book: Row,
  volumes: Row[],
  chapters: Row[],
  writing: { chapters: Row[]; versions: Row[] },
) {
  const sameBook = (row: Row) => String(row.bookId) === String(book.id);
  const sort = (a: Row, b: Row) =>
    a.sortNo - b.sortNo || Number(a.id) - Number(b.id);
  const ordered = volumes.filter(sameBook).sort(sort);
  const names = new Set(
    ordered.filter((v) => !v.deletedAt).map((v) => v.title),
  );
  let position = 0;
  for (const [i, volume] of ordered.entries()) {
    const rows = chapters
      .filter((c) => sameBook(c) && String(c.volumeId) === String(volume.id))
      .sort(sort);
    const removed = rows.filter((c) => c.deletedAt);
    if (volume.deletedAt || removed.length) {
      const records: Row[] = [];
      const versions: Row[] = [];
      for (const row of removed) {
        const drafts = writing.chapters.filter(
          (d) => sameBook(d) && Number(d.chapterId) === Number(row.id),
        );
        if (
          drafts.length !== 1 ||
          drafts[0].conflict ||
          drafts[0].workflowPreview
        )
          continue;
        const draft = drafts[0];
        const history = writing.versions
          .filter((v) => matchesVersion(v, book.id, row.id, draft.userId))
          .sort((a, b) => b.createdAt - a.createdAt);
        const { deletedAt, ...meta } = row;
        records.push({
          ...meta,
          textContent: draft.textContent,
          contentJson: draft.contentJson,
        });
        versions.push({
          id: row.id,
          ...importedHistory(history,draft),
        });
      }
      if (volume.deletedAt && records.length !== rows.length) {
        position += rows.length;
        continue;
      }
      const { deletedAt, ...meta } = volume;
      const restored = readTransfer(
        JSON.stringify({
          version: 1,
          book,
          volumes: [meta],
          chapters: records,
          inkboat: { version: 1, versions, cards: [], jot: "" },
        }),
      ).books[0];
      const entries = restored.chapters.map((chapter, j) => {
        (
          chapter as typeof chapter & { legacy: { chapter: Row } }
        ).legacy.chapter.wasRemoved = true;
        return {
          at: position + rows.findIndex((c) => c.id === records[j].id),
          chapter,
        };
      });
      const time = (raw: string) => Math.max(0, Date.parse(raw) || 0);
      if (volume.deletedAt) {
        let source = volume.title;
        while (names.has(source)) source += "（原卷）";
        names.add(source);
        const row = (restored as typeof restored & Source).legacy.volumes[0];
        (item as Book & Source).legacy.volumes.push({
          ...row,
          source,
          wasRemoved: true,
        });
        (item.volumeAliases ??= []).push({ source, title: null });
        (item.sectionTrash ??= []).push({
          kind: "volume",
          volume: volume.title,
          positions: [i],
          rows: entries,
          selected: position,
          removedAt: time(volume.deletedAt),
          sourceVolume: source,
          ...(restored.prosePlan?.volumes[0]?{volumePlan:restored.prosePlan.volumes[0]}:{}),
        });
      } else {
        for (const entry of entries)
          (item.sectionTrash ??= []).push({
            kind: "chapter",
            volume: volume.title,
            positions: [i],
            rows: [entry],
            selected: entry.at,
            removedAt: time(rows[entry.at - position].deletedAt),
          });
      }
    }
    position += rows.length;
  }
  item.sectionTrash?.sort((a, b) => b.removedAt - a.removedAt);
}

export function removedVolumeIds(book: Book) {
  const records = (book as Book & Partial<Source>).legacy?.volumes ?? [];
  return new Set(records.filter((v) => v.wasRemoved).map((v) => String(v.id)));
}

// ZIP contains both active and deleted drafts. Reconstruct the complete
// directory on a temporary copy so the usual ID and history mapping applies.
export function archiveSections(active: Book) {
  const volumes = new Map<string, string>();
  const chapters = new Map<Book["chapters"][number], string>();
  if (!active.sectionTrash?.length) return { book: active, volumes, chapters };
  const book = {
    ...active,
    materials:active.materials&&{...active.materials},
    volumeNames: [...(active.volumeNames ?? [])],
    volumeAliases: active.volumeAliases?.map((alias) => ({ ...alias })),
    sectionTrash: active.sectionTrash.slice(),
    chapters: active.chapters.slice(),
  };
  for (const original of active.sectionTrash) {
    const index = book.sectionTrash.indexOf(original);
    const item = {
      ...original,
      rows: original.rows.map((row) => ({
        ...row,
        chapter: { ...row.chapter },
      })),
    };
    book.sectionTrash[index] = item;
    const iso = new Date(item.removedAt).toISOString();
    const title = restoreName(book, item);
    if (!volumeOrder(book).includes(title)) volumes.set(title, iso);
    for (const row of item.rows) chapters.set(row.chapter, iso);
    restoreSection(book, item);
  }
  book.index = book.chapters.indexOf(active.chapters[active.index]);
  return { book, volumes, chapters };
}
