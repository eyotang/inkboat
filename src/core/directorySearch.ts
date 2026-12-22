import { volumeOrder, type Library } from "./library.ts";
type Book = Library["books"][number];
type Chapter = Book["chapters"][number];

export function directoryTitle(chapter: Chapter) {
  const title = chapter.title.trim() || "未命名章节";
  if (/^第[0-9一二三四五六七八九十百千万零〇两]+[章节回]/.test(title))
    return title;
  const row = (
    chapter as Chapter & { legacy?: { chapter?: { sortNo?: number } } }
  ).legacy?.chapter;
  const n = Number(row?.sortNo);
  return Number.isSafeInteger(n) && n > 0 ? "第" + n + "章 " + title : title;
}

// Retain book indices even when a chapter is the only result in its volume.
export function directoryGroups(book: Book, input: string) {
  const term = input.trim().toLowerCase();
  const matches = (s: string) => s.toLowerCase().includes(term);
  const groups = volumeOrder(book).map((name, index) => ({
    name,
    index,
    rows: [] as number[],
    match: !term || matches(name || "未分卷"),
  }));
  const byVolume = new Map(groups.map((group) => [group.name, group]));
  book.chapters.forEach((chapter, i) => {
    const group = byVolume.get(chapter.volume)!;
    if (group.match || matches(directoryTitle(chapter))) group.rows.push(i);
  });
  return groups.filter((g) => g.match || g.rows.length);
}

// Odd entries are literal matches in the original casing.
export function directoryParts(label: string, input: string) {
  const term = input.trim();
  if (!term || term.length > label.length) return [label];
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return label.split(new RegExp("(" + escaped + ")", "gi"));
}
