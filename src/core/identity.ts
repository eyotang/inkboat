import { localGroupNames } from "./bookGroups.ts";
import type { Card } from "./cards.ts";
import { identify } from "./bookIds.ts";
import { emptyShelf, type Library } from "./library.ts";

export { identify };
export function appendLibrary(target: Library, source: Library) {
  identify(source);
  // Never append the editor's empty slot as a work. Keep incoming trash,
  // even when its entire shelf is empty.
  const active = emptyShelf(source) ? [] : source.books;
  const incoming = [...active, ...source.trash.map((row) => row.book)];
  // A second snapshot can contain the same imported batch. Preserve its
  // source bytes and IDs, but keep the two sets of chapter edits independent.
  const keyOf = (a: NonNullable<Library["books"][number]["archive"]>) =>
    JSON.stringify([a.source, a.batch]);
  const existing = new Set(
    [...target.books, ...target.trash.map((row) => row.book)].flatMap((b) =>
      b.archive ? [keyOf(b.archive)] : [],
    ),
  );
  for(const note of target.inspirations)if(note.sparkOrigin)existing.add(keyOf(note.sparkOrigin));
  for (const link of target.groupLinks ?? []) existing.add(keyOf(link));
  const replacements = new Map<string, string>();
  const original = new Map(incoming.map((o) => [o.localBookId, o]));
  const links = incoming.flatMap((o) =>
    (o.plans ?? []).flatMap((plan) => {
      const dest = plan.resultBookId && original.get(plan.resultBookId);
      return dest ? [{ plan, dest }] : [];
    }),
  );
  const created = incoming.flatMap((o) =>
    (o.runs ?? []).flatMap(({ turn }) => {
      const draft = turn?.creation,
        dest = draft?.appliedBookId && original.get(draft.appliedBookId);
      return draft && dest ? [{ draft, dest }] : [];
    }),
  );
  for (const owner of incoming) {
    if (owner.archive) {
      const key = keyOf(owner.archive);
      if (existing.has(key)) {
        const batch = replacements.get(key) ?? crypto.randomUUID();
        replacements.set(key, batch);
        owner.archive = { ...owner.archive, batch };
      }
    }
    // Attachment files and source book IDs are local to the originating library.
    delete owner.attachmentScopes;
    delete owner.researchTasks;
    delete owner.agentBatches;
    delete owner.agentControls;
    delete owner.agentCovers;
    for (const run of owner.runs ?? []) delete run.agentTaskId;
    for (const { turn } of owner.runs ?? [])
      if (turn?.material) turn.material.bookId = 0;
    for (const chat of owner.miaobi ?? []) chat.bookId = "0";
    owner.localBookId = 0;
    // A merged copy has its own book identity. Never share its JSONL file
    // with the source, even if both copies still contain the same answers.
    const ids = new Map<string, string>();
    for (const { pi } of owner.runs ?? []) {
      if (!pi) continue;
      const fresh = ids.get(pi.session) ?? crypto.randomUUID();
      ids.set(pi.session, fresh);
      pi.session = fresh;
    }
  }
  const local = new Set([...localGroupNames(target), ...localGroupNames(source)]);
  for (const link of source.groupLinks ?? []) {
    const key = keyOf(link);
    if (existing.has(key) && !replacements.has(key)) replacements.set(key, crypto.randomUUID());
    (target.groupLinks ??= []).push({ ...link, batch: replacements.get(key) ?? link.batch });
  }
  for (const link of target.groupLinks ?? []) if (local.has(link.title)) link.local = true;
  const existingNotes = new Set(target.inspirations.map(c=>JSON.stringify(c)));
  // Sharing is a grant within one library, not permission for a merged library.
  for(const {sparkShared: _grant, sparkLink: _link, sparkSourceBook: _source, ...card} of source.inspirations){
    const link=card.sparkOrigin;
    if(link){
      const batch=replacements.get(keyOf(link))??link.batch;
      target.inspirations.push({...card,sparkOrigin:{...link,batch}});
    } else if(!existingNotes.has(JSON.stringify(card))) target.inspirations.push({...card});
  }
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
  if (active.length) {
    if (emptyShelf(target)) target.books.pop();
    delete target.starterId;
    target.index = target.books.length;
    target.books.push(...active);
  }
  target.trash.push(...source.trash);
  target.groupNames = [
    ...new Set([...target.groupNames, ...source.groupNames]),
  ];
  identify(target);
  for (const { draft, dest } of created) draft.appliedBookId = dest.localBookId;
  for (const { plan, dest } of links) plan.resultBookId = dest.localBookId;
}

type Named = { localBookId: number; name: string };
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
