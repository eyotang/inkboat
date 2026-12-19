import type { Library } from "./library.ts";
type Book = Library["books"][number];
export function recycle(data: Library, owner: Book) {
  const i = data.books.indexOf(owner);
  if (i < 0 || data.books.length === 1) return false;
  data.trash.unshift({ book: owner, position: i });
  data.books.splice(i, 1);
  if (data.index > i || data.index === data.books.length) data.index--;
  return true;
}
export function bringBack(data: Library, index: number) {
  const entry = data.trash[index];
  if (!entry) return;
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
    data.groupNames = all.map((g) => (g === old ? title : g));
  } else data.groupNames = [...all, title];
  return true;
}
