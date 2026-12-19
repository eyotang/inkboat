import type { Card } from "./cards.ts";
type Owner = { localBookId: number };
type Library = {
  lastBookId: number;
  books: Owner[];
  trash: { book: Owner; position: number }[];
  groupNames: string[];
  prompts?: Card[];
  index: number;
};
const all = (library: Library) => [
  ...library.books,
  ...library.trash.map((row) => row.book),
];
// Package IDs live inside their own reference trees. Never promote them to library keys.
export function identify(library: Library) {
  const used = new Set<number>(),
    pending: Owner[] = [];
  let last =
    Number.isSafeInteger(library.lastBookId) && library.lastBookId >= 0
      ? library.lastBookId
      : 0;
  for (const owner of all(library)) {
    const id = owner.localBookId;
    if (Number.isSafeInteger(id) && id > 0 && !used.has(id)) {
      used.add(id);
      last = Math.max(last, id);
    } else pending.push(owner);
  }
  for (const owner of pending) {
    if (last >= Number.MAX_SAFE_INTEGER) last = 0;
    while (used.has(++last)) {}
    owner.localBookId = last;
    used.add(last);
  }
  library.lastBookId = last;
}
export function appendLibrary(target: Library, source: Library) {
  const incoming = all(source);
  for (const owner of incoming) owner.localBookId = 0;
  if (source.prompts?.length) {
    const items = (target.prompts ??= []);
    const key = (c: Card) => JSON.stringify([c.title, c.content, c.removed]);
    const existing = new Set(items.map(key));
    for (const card of source.prompts)
      if (!existing.has(key(card))) {
        items.push({ ...card });
        existing.add(key(card));
      }
  }
  target.index = target.books.length;
  target.books.push(...source.books);
  target.trash.push(...source.trash);
  target.groupNames = [
    ...new Set([...target.groupNames, ...source.groupNames]),
  ];
  identify(target);
}

type Named = Owner & { name: string };
export function bookLabel(
  library: { books: Named[]; trash: { book: Named }[] },
  book: Named,
) {
  const label = (x: Named) => x.name.trim() || "未命名作品";
  const same = (x: Named) =>
    x.localBookId !== book.localBookId && label(x) === label(book);
  return (
    label(book) +
    (/#\d+$/.test(label(book)) ||
    library.books.some(same) ||
    library.trash.some((x) => same(x.book))
      ? " #" + book.localBookId
      : "")
  );
}
