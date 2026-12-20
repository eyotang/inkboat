import type { Card } from "./cards.ts";
type Owner = { localBookId: number; plans?: { resultBookId?: number }[] };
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
  // Validate links before assigning new IDs. A missing or ambiguous target
  // must not resolve to a different work that happens to reuse the number.
  const owners = all(library);
  const counts = new Map<number, number>();
  for (const o of owners)
    counts.set(o.localBookId, (counts.get(o.localBookId) ?? 0) + 1);
  for (const o of owners)
    for (const plan of o.plans ?? []) {
      if (
        plan.resultBookId !== undefined &&
        (plan.resultBookId === o.localBookId ||
          counts.get(plan.resultBookId) !== 1)
      )
        delete plan.resultBookId;
    }
  const used = new Set<number>(),
    pending: Owner[] = [];
  let last =
    Number.isSafeInteger(library.lastBookId) && library.lastBookId >= 0
      ? library.lastBookId
      : 0;
  for (const owner of owners) {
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
  identify(source);
  const incoming = all(source);
  const original = new Map(incoming.map((o) => [o.localBookId, o]));
  const links = incoming.flatMap((o) =>
    (o.plans ?? []).flatMap((plan) => {
      const dest = plan.resultBookId && original.get(plan.resultBookId);
      return dest ? [{ plan, dest }] : [];
    }),
  );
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
  for (const { plan, dest } of links) plan.resultBookId = dest.localBookId;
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
