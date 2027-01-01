import {
  applyCreationDraft,
  creationText,
  parseCreationDraft,
} from "../core/creationDraft";
import { book } from "../core/library";
import type { Run } from "../core/writing";
import type { Session } from "./session";

export const bookProposalText = creationText;

export function decideCreation(session: Session, r: Run, fields?: unknown) {
  const proposal = r.turn?.creation;
  if (
    !session.ready() ||
    session.failed() ||
    !session.b().runs.includes(r) ||
    r.turn?.removed ||
    !proposal ||
    r.applied ||
    proposal.declined ||
    proposal.appliedBookId
  )
    return "当前作品或候选已变化，请重新核对";
  if (fields === undefined) {
    session.edit(() => {
      proposal.declined = true;
    });
    return "";
  }
  try {
    const next = parseCreationDraft({ entity: "book", fields });
    if (proposal.revision !== undefined) next.revision = proposal.revision;
    if (!session.canChangeBook()) return "语音尚未停止，暂不能切换作品";
    const text = bookProposalText(next);
    session.edit(() => {
      applyCreationDraft(session.data(), next, book, Date.now());
      r.turn!.creation = next;
      r.output = text;
      r.applied = true;
    });
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : "新书候选无效，请检查书名和资料";
  }
}
