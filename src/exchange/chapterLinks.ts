import { importStories, storyChapters } from "./stories.ts";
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
    function checkOwner(owner: unknown, chapter: unknown, kind: string) {
      if (
        !book ||
        !books.has(book) ||
        key(doc.bookId) !== book ||
        key(owner) !== book ||
        !key(chapter) ||
        owners.get(key(chapter)) !== book
      )
        throw Error(
          kind +
            "关联章节缺失、已删除或" +
            (kind === "时间线" ? "事件" : kind) +
            "归属与章节不符",
        );
    }
    if (doc?.version===1) {
      const graph=importStories(doc,book);
      if(graph) storyChapters(graph,id=>checkOwner(doc.bookId,id,"故事线"));
    }
    for (const event of doc?.timelineEvents ?? []) {
      // Some legacy events only have the enclosing reference document's owner.
      // Never let an explicit conflicting book ID override that document.
      if (event?.chapterId != null)
        checkOwner(
          event.bookId === undefined ? doc.bookId : event.bookId,
          event.chapterId,
          "时间线",
        );
    }
    for (const setting of doc?.worldSettings ?? []) {
      const links = setting?.relatedChapterIds;
      if (links === undefined) continue;
      if (!Array.isArray(links)) throw Error("设定关联章节列表无效");
      for (const chapter of links) checkOwner(setting.bookId, chapter, "设定");
    }
  }
}
