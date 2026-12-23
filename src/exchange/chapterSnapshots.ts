import { emptyShelf, type Library } from "../core/library.ts";
import { recycledChapters } from "../core/recycle.ts";
import { singleBook } from "./legacy.ts";
import { portableIds } from "./portableIds.ts";
type Book = Library["books"][number];
type Row = Record<string, any>;

// Old books and newly created chapters have no durable numeric file ID.
// Persist IDs on first backup. Never use an array position for later matches.
export function pendingSnapshotIds(library: Library) {
  const missing: Book["chapters"] = [];
  if (emptyShelf(library)) return missing;
  for (const book of library.books) {
    const seen = new Set<number>();
    for (const c of [...book.chapters, ...recycledChapters(book)]) {
      const id = c.snapshotId;
      if (
        id === undefined ||
        !Number.isSafeInteger(id) ||
        id >= 0 ||
        seen.has(id)
      )
        missing.push(c);
      else seen.add(id);
    }
  }
  return missing;
}
export function assignSnapshotIds(library: Library, missing: Book["chapters"]) {
  const used = new Set(
    library.books.flatMap((b) =>
      [...b.chapters, ...recycledChapters(b)].map((c) => c.snapshotId),
    ),
  );
  for (const c of missing) {
    let id = 0;
    do {
      id = -parseInt(crypto.randomUUID().replace(/-/g, "").slice(0, 13), 16);
    } while (!id || used.has(id));
    c.snapshotId = id;
    used.add(id);
  }
}
export function chapterBatch(book: Book, at: number) {
  const ids = book.chapters.map((c) => c.snapshotId!);
  if (
    ids.some((id) => !Number.isSafeInteger(id) || id >= 0) ||
    new Set(ids).size !== ids.length
  )
    throw Error("章节编号异常");
  const bookId = String(book.localBookId);
  let data: ReturnType<typeof singleBook> | undefined,
    reference: Row | undefined,
    failed = 0;
  try {
    data = singleBook(book, true);
    portableIds(data, ids);
    reference = data.reference;
    if (reference) {
      for (const rows of Object.values(reference))
        if (Array.isArray(rows))
          for (const row of rows) if (row.bookId != null) row.bookId = bookId;
      // The reference implementation's scanner requires at least one of its original tables.
      reference.characters ??= [];
      if (!Object.values(reference).some((v) => Array.isArray(v) && v.length))
        reference = undefined;
    }
  } catch {
    // Reference projection failure must not cost this book its chapter backups.
    failed++;
    reference = undefined;
  }
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    "-" +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds());
  const names = [
    ...new Set([
      ...(book.volumeNames ?? []),
      ...book.chapters.map((c) => c.volume),
    ]),
  ];
  const counts = new Map<string, number>();
  const chapters = book.chapters.map((c, i) => {
    const item = data?.chapters[i];
    const vi = item
      ? data!.volumes.findIndex((v) => String(v.id) === String(item.volumeId))
      : names.indexOf(c.volume);
    const volumeId = String(vi + 1);
    const orderNo = (counts.get(volumeId) ?? 0) + 1;
    counts.set(volumeId, orderNo);
    return {
      bookId,
      volumeId,
      volumeTitle: c.volume,
      chapterId: ids[i],
      title: c.title,
      textContent: c.body,
      contentJson: c.formatted?.body === c.body ? c.formatted.doc : null,
      updatedAt: c.edited || null,
      remoteVersion: c.versionBase ?? 0,
      orderNo,
      volumeOrderNo: vi + 1,
    };
  });
  return {
    batch: {
      at,
      stamp,
      exportedAt: date.toISOString(),
      bookId: book.localBookId,
      bookTitle: book.name,
      reference,
      chapters,
    },
    failed,
  };
}
