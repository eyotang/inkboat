import { draftRef } from "../core/drafts";
import { applyMaterial, materialText } from "../core/materials";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import { approvedCards, commitMaterial } from "./materials";

export function materialBatch(
  session: Session,
  path: Run[],
  thread: string,
  ids?: string[],
) {
  const owner = session.b();
  const fail = () => Error("资料候选不属于当前会话或已变化，请重新核对");
  if (
    !thread ||
    !session.ready() ||
    session.failed() ||
    (ids !== undefined &&
      (!Array.isArray(ids) ||
        !ids.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => typeof id !== "string" || !id)))
  )
    throw fail();
  const selected = ids && new Set(ids);
  function pending(run: Run) {
    const turn = run.turn,
      draft = turn?.material;
    return (
      !!draft &&
      !!turn &&
      !run.applied &&
      !turn.removed &&
      !draft.declined &&
      !draft.appliedEntityId &&
      turn.thread === thread &&
      draft.bookId === owner.localBookId &&
      owner.runs.includes(run) &&
      path.includes(run)
    );
  }
  const candidates = path
    .filter(pending)
    .sort((a, b) => a.time - b.time)
    .map((run) => {
      const id = draftRef(owner, run)!.draftId,
        draft = run.turn!.material!;
      return { run, id, draft, version: JSON.stringify(draft) };
    })
    .filter((row) => !selected || selected.has(row.id));
  const count = (id: string) =>
    owner.runs.filter((r) => draftRef(owner, r)?.draftId === id).length;
  if (
    (selected && candidates.length !== selected.size) ||
    new Set(candidates.map((row) => row.id)).size !== candidates.length ||
    candidates.some((row) => count(row.id) !== 1)
  )
    throw fail();
  const items = candidates.map(({ id, draft }) => ({
    id,
    title: draft.title,
    detail: materialText(draft),
  }));
  function apply() {
    if (
      session.b() !== owner ||
      !session.ready() ||
      session.failed() ||
      candidates.some(
        ({ run, id, draft, version }) =>
          !pending(run) ||
          draftRef(owner, run)?.draftId !== id ||
          count(id) !== 1 ||
          run.turn!.material !== draft ||
          JSON.stringify(draft) !== version,
      )
    )
      throw fail();
    if (!candidates.length) return [];
    // Exercise the exact sequence against a disposable copy. The second write
    // may conflict with the first even when both previews were valid on their own.
    const approved = new Set(approvedCards(session));
    const probe: typeof owner = JSON.parse(JSON.stringify(owner));
    const excluded = new Set(
      probe.cards.filter((_, i) => !approved.has(owner.cards[i])),
    );
    for (const { draft } of candidates)
      applyMaterial(
        probe,
        probe.cards.filter((c) => !excluded.has(c) && !c.removed),
        draft,
      );
    session.edit(() => {
      for (const { run } of candidates) commitMaterial(session, run);
    });
    return candidates.map(({ id, draft }) => ({ id, title: draft.title }));
  }
  return { items, apply };
}
