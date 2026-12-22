import { batchStepMessage, type AgentBatch } from "../core/agentBatch.ts";
import { draftRef } from "../core/drafts.ts";
import { branch } from "../core/piHistory.ts";
import { blank } from "../core/queue.ts";
import type { Run } from "../core/writing.ts";
import { studyHash } from "../exchange/breakdown.ts";
import type { Session } from "./session.ts";

type Book = ReturnType<Session["b"]>;

function sameBranch(owner: Book, task: AgentBatch, run: Run) {
  if (task.anchor === undefined) return true;
  const turns = owner.runs.filter(
    (r) => r.turn?.thread === task.thread && !r.turn.removed,
  );
  return branch(turns, run.pi?.id).some(
    (r) => r.time === task.anchor && !!r.batchGoals,
  );
}

// Revisions of chapters with existing prose are edits, not new instalments.
// The revision base in revisions.ts is a fingerprint, not the source text.
function emptyTarget(owner: Book, run: Run) {
  const revision = run.revision;
  if (!revision || revision.declined) return;
  const targets = owner.chapters.filter((c) => c.agentKey === revision.key);
  if (targets.length !== 1) return;
  const c = targets[0];
  if (!run.applied && (!blank(c) || c.step)) return;
  if (revision.base !== studyHash(JSON.stringify([c.volume, c.title, ""])))
    return;
  return owner.chapters.indexOf(c) + 1;
}

export function batchCandidate(owner: Book, task: AgentBatch, run: Run) {
  const turn = run.turn;
  if (
    !turn ||
    turn.thread !== task.thread ||
    turn.removed ||
    !run.output.trim() ||
    run.task !== "写作对话" ||
    !owner.runs.includes(run) ||
    !sameBranch(owner, task, run)
  )
    return;
  const draftId = draftRef(owner, run)?.draftId;
  if (
    !draftId ||
    task.steps.some((s) => s.status === "done" && s.draftId === draftId) ||
    owner.runs.some((r) => r !== run && draftRef(owner, r)?.draftId === draftId)
  )
    return;
  if (run.revision) {
    const chapterId = emptyTarget(owner, run);
    if (chapterId) return { draftId, chapterId };
    return;
  }
  const d = turn.newChapter;
  if (!d || d.declined) return;
  if (!run.applied) return { draftId };
  const matches = owner.chapters.filter(
    (c) => c.volume === d.volume && c.body === run.output,
  );
  const selected = owner.chapters[owner.index];
  const chapter =
    matches.length === 1
      ? matches[0]
      : matches.includes(selected)
        ? selected
        : undefined;
  return {
    draftId,
    chapterId: chapter ? owner.chapters.indexOf(chapter) + 1 : undefined,
  };
}

// A manual follow-up can replace a missing result, but a different same-thread
// question (or a delayed automatic turn) must never acquire a batch step.
export function supplementalDraft(owner: Book, task: AgentBatch, run: Run) {
  const step = task.steps[task.cursor],
    turn = run.turn;
  if (
    task.waitingReason !== "no_draft" ||
    !turn ||
    run.applied ||
    turn.draftEdit ||
    run.model !== task.model ||
    run.time < task.updatedAt ||
    run !==
      owner.runs.find(
        (r) => r.turn?.thread === task.thread && !r.turn.removed,
      ) ||
    turn.question.startsWith("【批量写作")
  )
    return false;
  const asksForStep = new RegExp(
    "(?:连写|批量写作)\\s*第\\s*" + (step.index + 1) + "\\s*章(?:\\D|$)",
  ).test(turn.question);
  const namesGoal =
    turn.question.includes(step.goal) &&
    /(?:补写|重写|续写|连写|这一章|本轮)/.test(turn.question);
  return (asksForStep || namesGoal) && !!batchCandidate(owner, task, run);
}

export function linkedBatchRun(owner: Book, task: AgentBatch) {
  const step = task.steps[task.cursor];
  if (!step.draftId) return;
  return owner.runs.find(
    (run) =>
      run.turn?.thread === task.thread &&
      !run.turn.removed &&
      draftRef(owner, run)?.draftId === step.draftId,
  );
}

// The host may have saved a candidate and then stopped before the settlement
// callback. Never claim an ordinary same-thread draft on a timestamp alone.
export function interruptedBatchRun(owner: Book, task: AgentBatch) {
  const step = task.steps[task.cursor];
  if (step.status !== "writing" || !step.startedAt) return;
  const message = batchStepMessage(task);
  const matches = owner.runs.filter(
    (run) =>
      run.time >= step.startedAt! &&
      run.turn?.thread === task.thread &&
      !run.turn.removed &&
      (run.turn.draftEdit?.initialQuestion ?? run.turn.question) === message &&
      !!batchCandidate(owner, task, run),
  );
  if (matches.length > 1) throw Error("本轮有多份候选，请先核对作品和会话");
  return matches[0];
}
