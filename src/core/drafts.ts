import { chapterDraftLimit } from "./revisionFormat.ts";
import type { Library } from "./library.ts";
import type { Run } from "./writing.ts";

type Book = Library["books"][number];

// A candidate owns its creation time even when its text or display order
// changes. This also gives older libraries an ID without rewriting them.
export function draftRef(owner: Book, run: Run) {
  const entity = run.turn?.creation ?? run.turn?.material;
  if (entity) {
    const revision = entity.revision ?? 1;
    return {
      draftId: [
        "draft",
        owner.localBookId,
        run.time,
        entity.entity === "book" ? "book" : "material",
      ].join("-"),
      revision,
      draftRevision: revision,
    };
  }
  if (!run.revision && !run.turn?.newChapter) return;
  return {
    draftId: [
      "draft",
      owner.localBookId,
      run.time,
      run.revision?.key ?? "new",
    ].join("-"),
    revision: run.turn?.draftEdit?.revision ?? 0,
  };
}

export function pendingDraft(
  owner: Book,
  thread: string,
  id: unknown,
  revision?: unknown,
) {
  if (!thread || typeof id !== "string") return;
  const rows = owner.runs.filter((r) => draftRef(owner, r)?.draftId === id);
  if (rows.length !== 1) return;
  const r = rows[0];
  if (
    !r.turn ||
    r.turn.thread !== thread ||
    r.turn.removed ||
    r.turn.creation || r.turn.material || r.turn.skill ||
    r.applied ||
    r.revision?.declined ||
    r.turn.newChapter?.declined ||
    (revision !== undefined && revision !== draftRef(owner, r)!.revision)
  )
    return;
  return r;
}

export type DraftRequest = {
  question: string;
  model: string;
  decisions: string[];
  inputTokens: number;
  outputTokens: number;
  verbatim: boolean;
};

// Keep only the immediately preceding body, never a recursive copy of the run.
// The old object is detached so a stale adoption dialog cannot approve new text.
export function reviseDraft(
  owner: Book,
  thread: string,
  prior: Run,
  content: unknown,
  request?: DraftRequest,
): Run {
  const ref = draftRef(owner, prior);
  if (
    !ref ||
    pendingDraft(owner, thread, ref.draftId, ref.revision) !== prior ||
    ref.revision === Number.MAX_SAFE_INTEGER
  )
    throw Error("候选已变化，请重新核对。");
  const turn = prior.turn!;
  const limit = chapterDraftLimit;
  if (typeof content !== "string" || !content.trim() || content.length > limit)
    throw Error("候选正文不能为空，最多 " + limit + " 个字符。");
  if (content === prior.output) throw Error("候选正文没有变化。");
  const verbatim = request?.verbatim ?? false;
  if (verbatim && !request!.question.includes(content))
    throw Error("定稿必须逐字来自本轮作者。");
  return {
    ...prior,
    output: content,
    model: request?.model ?? prior.model,
    inputTokens: (prior.inputTokens || 0) + (request?.inputTokens ?? 0),
    outputTokens: (prior.outputTokens || 0) + (request?.outputTokens ?? 0),
    revision: prior.revision ? { ...prior.revision, verbatim } : undefined,
    turn: {
      ...turn,
      question: request?.question ?? turn.question,
      decisions: request
        ? request.decisions.length
          ? request.decisions
          : undefined
        : turn.decisions,
      newChapter: turn.newChapter
        ? { ...turn.newChapter, verbatim }
        : undefined,
      draftEdit: {
        initialQuestion: turn.draftEdit?.initialQuestion ?? turn.question,
        previous: prior.output,
        revision: ref.revision + 1,
        manual: !request,
      },
    },
  };
}
