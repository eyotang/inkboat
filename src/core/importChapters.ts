import { chapter, volumeOrder, type Library } from "./library.ts";
import { orderedVolumes, volumeEnd } from "./directoryOrder.ts";
import { chapterCounts } from "./wordCount.ts";
import { sameJson } from "./sameJson.ts";
type Book = Library["books"][number];
type Chapter = Book["chapters"][number];

// Only consume a fresh, unlinked shell. A blank editor can still represent
// an existing draft with history, a bookmark, or a reference from a plan.
export function emptyImportShell(book: Book) {
  return (
    volumeOrder(book).length === 1 &&
    !book.archive &&
    !("legacy" in book) &&
    !book.prosePlan &&
    !book.workflow &&
    !book.sectionTrash?.length &&
    !book.materials?.volumes?.length &&
    !book.volumeAliases?.length &&
    book.chapters.every((c) => {
      const { created, ...row } = c;
      return (
        /^第[0-9零一二三四五六七八九十百千万两]+章$/.test(c.title) &&
        sameJson(row, { ...chapter(1), volume: c.volume, title: c.title })
      );
    })
  );
}

export function appendChapters(
  book: Book,
  source: Book,
  selected: ReadonlySet<number>,
  forcedVolume?: string,
  created = Date.now(),
) {
  const groups = new Map<string, Chapter[]>();
  let first: Chapter | undefined,
    addedWords = 0,
    addedChapters = 0;
  // Never attach foreign IDs, pending drafts or writing statistics.
  for (const [i, c] of source.chapters.entries()) {
    if (!selected.has(i)) continue;
    const volume = forcedVolume ?? c.volume;
    const row = {
      ...chapter(1),
      volume,
      created,
      title: c.title,
      body: c.body,
      rich: c.rich,
      formatted: c.formatted,
      history: c.history,
      formats: c.formats,
      versionMeta: c.versionMeta,
      versionBase: c.versionBase,
      prosePlan: c.prosePlan,
    };
    first ??= row;
    if (!groups.has(volume)) groups.set(volume, []);
    groups.get(volume)!.push(row);
    addedWords += chapterCounts(row).wordCount;
    addedChapters++;
  }
  if (!first) throw Error("请选择要导入的章节");
  const reuse = forcedVolume === undefined && emptyImportShell(book);
  const names = reuse ? [first.volume] : volumeOrder(book);
  const order = new Set(names);
  for (const title of groups.keys()) order.add(title);
  const volumeNames = orderedVolumes(book, [...order]);
  let chapters: Chapter[];
  if (forcedVolume !== undefined) {
    const at = volumeEnd(book, forcedVolume);
    chapters = book.chapters
      .slice(0, at)
      .concat(groups.get(forcedVolume)!, book.chapters.slice(at));
  } else {
    const existing = new Map<string, Chapter[]>();
    if (!reuse)
      for (const c of book.chapters) {
        if (!existing.has(c.volume)) existing.set(c.volume, []);
        existing.get(c.volume)!.push(c);
      }
    chapters = [...order].flatMap((name) =>
      (existing.get(name) ?? []).concat(groups.get(name) ?? []),
    );
  }
  const totalWords = chapters.reduce(
    (n, c) => n + chapterCounts(c).wordCount,
    0,
  );
  book.volumeNames = volumeNames;
  book.chapters = chapters;
  book.index = chapters.indexOf(first);
  return {
    addedVolumes: order.size - names.length,
    addedChapters,
    addedWords,
    totalWords,
  };
}
