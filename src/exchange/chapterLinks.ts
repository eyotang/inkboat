type Row = Record<string, unknown>;
type Batch = {
  lib: { books: Row[]; chapters: Row[] };
  files: Record<string, Uint8Array>;
};
const key = (v: unknown) =>
  (typeof v === "string" || typeof v === "number") &&
  /^-?[1-9]\d*$/.test(String(v)) &&
  Number.isSafeInteger(Number(v))
    ? String(v)
    : "";
// Validate inside each source namespace before assigning any new chapter IDs.
// A dangling ID must never become a valid reference by allocation in another batch.
export function validateChapterLinks({ lib, files }: Batch) {
  const raw = files["idb/reference.json"];
  if (!raw) return;
  const table = JSON.parse(new TextDecoder().decode(raw));
  const books = new Set(
    lib.books.filter((b) => !b.deletedAt).map((b) => key(b.id)),
  );
  const owners = new Map(
    lib.chapters
      .filter((c) => !c.deletedAt)
      .map((c) => [key(c.id), key(c.bookId)]),
  );
  for (const { key: id, value: doc } of table.records) {
    const book = key(id);
    for (const setting of doc?.worldSettings ?? []) {
      const links = setting?.relatedChapterIds;
      if (links === undefined) continue;
      if (!Array.isArray(links)) throw Error("设定关联章节列表无效");
      for (const chapter of links) {
        if (
          !book ||
          !books.has(book) ||
          key(doc.bookId) !== book ||
          key(setting.bookId) !== book ||
          !key(chapter) ||
          owners.get(key(chapter)) !== book
        )
          throw Error("设定关联章节缺失、已删除或设定归属与章节不符");
      }
    }
  }
}
