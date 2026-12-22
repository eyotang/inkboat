import { applyMaterial, reviewMaterial, materialText } from "../core/materials";
import type { Run } from "../core/writing";
import type { Session } from "./session";

export function approvedCards(session: Session) {
  const b = session.b();
  return b.cards.filter((c) => !c.removed && session.provenance.allowed(b, c));
}
// The caller owns a single edit transaction, including provenance updates.
export function commitMaterial(session: Session, r: Run, fields?: unknown) {
  const owner = session.b(),
    cards = approvedCards(session);
  const draft = r.turn!.material!;
  const target = reviewMaterial(owner, cards, draft, fields).old?.card;
  function commit() {
    const saved = applyMaterial(owner, cards, draft, fields);
    r.turn!.material = saved;
    r.output = materialText(saved);
    r.applied = true;
  }
  if (
    target &&
    target.referenceId !== undefined &&
    Object.hasOwn(fields ?? draft.fields, "groupId")
  )
    session.provenance.updateGroup(owner, target, commit);
  else commit();
}
export function decideMaterial(session: Session, r: Run, fields?: unknown) {
  const draft = r.turn?.material,
    owner = session.b();
  if (
    !session.ready() ||
    session.failed() ||
    !owner.runs.includes(r) ||
    r.turn?.removed ||
    !draft ||
    draft.bookId !== owner.localBookId ||
    r.applied ||
    draft.declined ||
    draft.appliedEntityId
  )
    return "资料候选或所属作品已变化，请重新核对";
  if (fields === undefined) {
    session.edit(() => {
      draft.declined = true;
    });
    return "";
  }
  try {
    session.edit(() => commitMaterial(session, r, fields));
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : "资料候选已变化，请重新读取";
  }
}
