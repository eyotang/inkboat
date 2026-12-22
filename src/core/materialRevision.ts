import type { Card } from "./cards.ts";
import type { ToolCall, ToolStep } from "./toolCatalog.ts";
import type { Owner } from "./materialIndex.ts";
import type { Run } from "./writing.ts";
import { draftRef, type DraftRequest } from "./drafts.ts";
import {
  parseCreationDraft,
  creationText,
  validCreationDraft,
} from "./creationDraft.ts";
import {
  validateEntityRevision,
  validMaterial,
  type MaterialDraft,
} from "./materialContract.ts";
import { prepareMaterial, reviewMaterial, materialText } from "./materials.ts";

function readCandidate(
  steps: ToolStep[],
  id: string,
  revision: number,
  material?: MaterialDraft,
) {
  return steps.some(({ call, result }) => {
    if (
      call.name !== "read_book" ||
      (call.args.view !== "drafts" && call.args.view !== "state")
    )
      return false;
    const { drafts } = JSON.parse(result);
    if (!Array.isArray(drafts)) return false;
    const rows = drafts.filter((d) => d?.draftId === id);
    if (rows.length !== 1) return false;
    const d = rows[0];
    return (
      d.status === "pending_author_confirmation" &&
      d.revision === revision &&
      d.draftRevision === revision &&
      d.targetId === material?.targetId &&
      (material
        ? d.kind === "entity" && d.entity === material.entity
        : d.kind === "book")
    );
  });
}

// An edit replaces the proposal, keeping its original Pi node, session and
// position. The existing run must stay detached from any open review dialog.
export function entityReplacement(
  owner: Owner,
  cards: Card[],
  thread: string,
  steps: ToolStep[],
  call: ToolCall,
  current: Pick<DraftRequest, "model" | "inputTokens" | "outputTokens">,
  path: Run[],
): { prior: Run; next: Run } {
  if (call.name !== "save_creation_draft") throw Error("候选请求无效");
  const { draftId, draftRevision, input } = validateEntityRevision(call.args);
  const rows = owner.runs.filter(
    (r) => draftRef(owner, r)?.draftId === draftId,
  );
  const prior = rows[0],
    turn = prior?.turn;
  if (
    !thread ||
    rows.length !== 1 ||
    !turn ||
    !path.includes(prior) ||
    turn.thread !== thread ||
    turn.removed ||
    turn.paused ||
    turn.newChapter ||
    turn.skill ||
    turn.draftEdit ||
    prior.revision ||
    prior.batchGoals ||
    prior.applied !== false ||
    !!turn.material === !!turn.creation ||
    draftRef(owner, prior)?.revision !== draftRevision
  )
    throw Error("候选已处理、版本变化或不属于本会话");
  if (!readCandidate(steps, draftId, draftRevision, turn.material))
    throw Error("请先读取待修改的候选编号及当前修订号");
  // Pi's append-only JSONL includes this node's original author question.
  // Changing the question would invalidate the file, including descendants.
  const revised = { ...turn };
  const next: Run = {
    ...prior,
    model: current.model,
    inputTokens: (prior.inputTokens || 0) + current.inputTokens,
    outputTokens: (prior.outputTokens || 0) + current.outputTokens,
    turn: revised,
  };
  if (turn.creation) {
    if (
      !validCreationDraft(turn.creation) ||
      turn.creation.declined ||
      turn.creation.appliedBookId !== undefined
    )
      throw Error("新书候选已处理或已失效");
    const creation = parseCreationDraft(input);
    creation.revision = draftRevision + 1;
    revised.creation = creation;
    next.output = creationText(creation);
  } else {
    const old = turn.material;
    if (!validMaterial(old) || old.origin === "outline")
      throw Error("候选类型不支持修改");
    // A fresh read must not rebase an existing proposal behind the author's
    // back. Check the old target and its links before validating the new ones.
    reviewMaterial(owner, cards, old);
    const material = prepareMaterial(owner, cards, input, steps);
    if (old.entity !== material.entity || old.targetId !== material.targetId)
      throw Error("不能变更候选的类型或目标编号");
    material.revision = draftRevision + 1;
    revised.material = material;
    next.output = materialText(material);
  }
  return { prior, next };
}
