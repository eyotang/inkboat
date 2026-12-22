import type { Card } from "./cards.ts";
type Owner = {
  localBookId: number;
  miaobi?: { bookId: string }[];
  researchTasks?: unknown[];
  attachmentScopes?: unknown[];
  plans?: { resultBookId?: number }[];
  runs?: {
    pi?: { session: string };
    turn?: {
      creation?: { appliedBookId?: number };
      material?: { bookId: number };
    };
  }[];
};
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
  for (const o of owners) {
    // appendLibrary clears both sides of a verified link to zero together.
    // Reject a mismatched link before a fresh ID could hide the mismatch.
    if (
      o.miaobi?.length &&
      (!Number.isSafeInteger(o.localBookId) ||
        o.localBookId < 0 ||
        o.miaobi.some((s) => s.bookId !== String(o.localBookId)))
    )
      throw Error("妙笔会话与所属作品不符");
    counts.set(o.localBookId, (counts.get(o.localBookId) ?? 0) + 1);
  }
  for (const o of owners)
    for (const plan of o.plans ?? []) {
      if (
        plan.resultBookId !== undefined &&
        (plan.resultBookId === o.localBookId ||
          counts.get(plan.resultBookId) !== 1)
      )
        delete plan.resultBookId;
    }
  for (const o of owners)
    for (const { turn } of o.runs ?? []) {
      if (turn?.material && turn.material.bookId !== o.localBookId)
        throw Error("创作候选与所属作品不符");
      const proposal = turn?.creation,
        id = proposal?.appliedBookId;
      if (
        proposal &&
        id !== undefined &&
        (id === o.localBookId || counts.get(id) !== 1)
      )
        delete proposal.appliedBookId;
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
    for (const { turn } of owner.runs ?? [])
      if (turn?.material) turn.material.bookId = last;
    for (const chat of owner.miaobi ?? []) chat.bookId = String(last);
    owner.localBookId = last;
    used.add(last);
  }
  library.lastBookId = last;
}
