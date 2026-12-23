import { book, emptyShelf, type Library } from "./library.ts";
import { identify } from "./identity.ts";
type Book = Library["books"][number];
export function recycle(data: Library, owner: Book) {
  const i = data.books.indexOf(owner);
  if (i < 0 || emptyShelf(data)) return false;
  data.trash.unshift({ book: owner, position: i, recycledAt: Date.now() });
  data.books.splice(i, 1);
  if (!data.books.length) {
    data.books.push(book(1));
    data.index = 0;
    identify(data);
    data.starterId = data.books[0].localBookId;
  } else if (data.index > i || data.index === data.books.length) data.index--;
  return true;
}
export function bringBack(data: Library, index: number) {
  const entry = data.trash[index];
  if (!entry) return;
  if (emptyShelf(data)) data.books.pop();
  delete data.starterId;
  data.trash.splice(index, 1);
  data.index = Math.min(entry.position, data.books.length);
  data.books.splice(data.index, 0, entry.book);
}
export function localCover(bytes: Uint8Array) {
  if (bytes.length > 2 * 1024 * 1024) throw Error();
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n);
  const jpeg =
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes.at(-2) === 255 &&
    bytes.at(-1) === 217;
  if (!jpeg && !png) throw Error();
  let str = "";
  for (let i = 0; i < bytes.length; i += 4096)
    str += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return "data:image/" + (png ? "png" : "jpeg") + ";base64," + btoa(str);
}
export function previewCover(b: Book) {
  const value = b.coverOverride ?? b.originalCover;
  return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/i.test(value)
    ? value
    : "";
}
export const groupName = (b: Book) => b.groupOverride ?? b.originalGroup;
export function groupNames(data: Library) {
  return [
    ...new Set(
      [
        ...data.groupNames,
        ...data.books.map(groupName),
        ...data.trash.map((x) => groupName(x.book)),
      ].filter(Boolean),
    ),
  ];
}
export function manageGroup(data: Library, old: string, value: string) {
  const title = value.trim();
  const all = groupNames(data);
  if (!title || all.includes(title) || (old && !all.includes(old)))
    return false;
  if (old) {
    for (const b of [...data.books, ...data.trash.map((x) => x.book)])
      if (groupName(b) === old) b.groupOverride = title;
    for (const link of data.groupLinks ?? []) if (link.title === old) link.title = title;
    data.groupNames = all.map((g) => (g === old ? title : g));
  } else {
    data.groupNames = [...all, title];
    const origin = data.books[data.index]?.archive;
    if (origin) (data.groupLinks ??= []).push({ source: origin.source, batch: origin.batch, id: "", title });
  }
  return true;
}

export function deleteGroup(data: Library, title: string) {
  const all = groupNames(data);
  if (!all.includes(title)) return false;
  for (const owner of [...data.books, ...data.trash.map((row) => row.book)])
    if (groupName(owner) === title) owner.groupOverride = "";
  if (data.groupLinks) {
    for (const link of data.groupLinks) if (link.title === title) link.title = "";
    data.groupLinks = data.groupLinks.filter(link => link.id || link.title);
  }
  data.groupNames = all.filter((g) => g !== title);
  return true;
}

export function updatedAt(b: Book) {
  return b.chapters.reduce(
    (t, c) => Math.max(t, c.edited ?? c.saved),
    b.profile?.updated || b.profile?.created || 0,
  );
}
export function recentBooks(data: Library) {
  if (emptyShelf(data)) return [];
  return data.books
    .map((book, index) => ({ book, index, time: updatedAt(book) }))
    // The reference implementation keeps the storage order when the two timestamps tie.
    .sort((left, right) => right.time - left.time)
    .slice(0, 2);
}
export const sortOptions = [
  "最近更新",
  "最早更新",
  "最新创建",
  "字数最多",
  "字数最少",
  "书名顺序",
] as const;
export type BookSort = (typeof sortOptions)[number];
export function catalogue(
  data: Library,
  query: string,
  group: string | null,
  sort: BookSort,
  label: (b: Book) => string,
  words: (b: Book) => number,
) {
  const search = query.trim().toLowerCase();
  type Row = { book: Book; label: string; edited: number; words: number };
  const groups = ["", ...groupNames(data)].map((name) => ({
    name,
    count: 0,
    rows: [] as Row[],
  }));
  const byName = new Map(groups.map((g) => [g.name, g]));
  let total = 0,
    matches = 0;
  for (const book of data.books) {
    const name = groupName(book);
    const title = label(book);
    const p = book.profile;
    if (
      search &&
      ![book.name, p?.category, p?.intro ?? book.notes, p?.tags.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(search)
    )
      continue;
    total++;
    const section = byName.get(name)!;
    section.count++;
    if (group !== null && name !== group) continue;
    section.rows.push({
      book,
      label: title,
      edited: updatedAt(book),
      words: words(book),
    });
    matches++;
  }
  const direction =
    sort === "最早更新" || sort === "字数最少" || sort === "书名顺序" ? 1 : -1;
  for (const section of groups)
    section.rows.sort((a, b) => {
      const diff =
        sort === "书名顺序"
          ? a.book.name.localeCompare(b.book.name, "zh-CN")
          : sort === "最新创建"
            ? (a.book.profile?.created ?? 0) - (b.book.profile?.created ?? 0)
            : sort === "字数最多" || sort === "字数最少"
              ? a.words - b.words
              : a.edited - b.edited;
      return direction * (diff || a.book.localBookId - b.book.localBookId);
    });
  return { groups, total, matches };
}
