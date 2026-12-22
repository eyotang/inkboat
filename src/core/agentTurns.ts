import { validReference, type AgentReference } from "./agentMentions.ts";
import { chapterDraftLimit } from "./revisionFormat.ts";
import { validAgentEvent, type AgentEvent } from "./agentTasks.ts";
import { maxToolSteps } from "./agentLimits.ts";
import { validProposal, type SkillProposal } from "./agentSkills.ts";

export type NewChapterProposal = {
  volume: string;
  volumeId: string;
  continuity?: "directory";
  referenceVersion?: 2;
  plan?: { summary: string; beats: string[] };
  placement: "fill" | "append";
  title: string;
  base: string;
  verbatim: boolean;
  declined?: boolean;
};

export function validChapterTitle(title: unknown): title is string {
  return (
    typeof title === "string" &&
    !!title.trim() &&
    title.length <= 120 &&
    !/[\r\n\0]/.test(title)
  );
}

function validNewChapter(d: NewChapterProposal) {
  return (
    !!d &&
    typeof d === "object" &&
    typeof d.volume === "string" &&
    !!d.volume.trim() &&
    typeof d.volumeId === "string" &&
    /^[1-9]\d*$/.test(d.volumeId) &&
    (d.referenceVersion === undefined || d.referenceVersion === 2) &&
    (d.plan === undefined ||
      (!!d.plan &&
        typeof d.plan.summary === "string" &&
        !!d.plan.summary.trim() &&
        d.plan.summary.length <= 400 &&
        Array.isArray(d.plan.beats) &&
        d.plan.beats.length <= 8 &&
        d.plan.beats.every(
          (x) =>
            typeof x === "string" &&
            !!x.trim() &&
            x.length <= 160 &&
            !x.includes("\0"),
        ))) &&
    (d.continuity === undefined || d.continuity === "directory") &&
    (d.placement === "fill" || d.placement === "append") &&
    validChapterTitle(d.title) &&
    typeof d.base === "string" &&
    /^[a-f0-9]{64}$/.test(d.base) &&
    typeof d.verbatim === "boolean" &&
    (d.declined === undefined || typeof d.declined === "boolean")
  );
}
import { validMaterial, type MaterialDraft } from "./materialContract.ts";
import { validCreationDraft, type CreationDraft } from "./creationDraft.ts";
export type AgentTurn = {
  references?: AgentReference[];
  event?: AgentEvent;
  material?: MaterialDraft;
  creation?: CreationDraft;
  thread: string;
  question: string;
  group?: string;
  removed?: boolean;
  title?: string;
  pinned?: boolean;
  paused?: boolean;
  decisions?: string[];
  skill?: SkillProposal;
  newChapter?: NewChapterProposal;
  draftEdit?: {
    revision: number;
    previous: string;
    manual: boolean;
    initialQuestion: string;
  };
};

export function validTurn(value: unknown): value is AgentTurn {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const t = value as AgentTurn;
  return (
    typeof t.thread === "string" &&
    typeof t.question === "string" &&
    (t.references === undefined ||
      (Array.isArray(t.references) && t.references.every(validReference))) &&
    (t.event === undefined || validAgentEvent(t.event)) &&
    (t.group === undefined || typeof t.group === "string") &&
    (t.removed === undefined || typeof t.removed === "boolean") &&
    (t.title === undefined ||
      (typeof t.title === "string" && t.title.length <= 80)) &&
    (t.paused === undefined ||
      (typeof t.paused === "boolean" &&
        (!t.paused || (!t.skill && !!t.decisions?.length)))) &&
    (t.pinned === undefined || typeof t.pinned === "boolean") &&
    (t.material === undefined ||
      (!t.creation &&
        !t.skill &&
        !t.newChapter &&
        !t.paused &&
        !t.draftEdit &&
        validMaterial(t.material))) &&
    (t.creation === undefined ||
      (!t.skill &&
        !t.newChapter &&
        !t.paused &&
        !t.draftEdit &&
        validCreationDraft(t.creation))) &&
    (t.skill === undefined || validProposal(t.skill)) &&
    (t.newChapter === undefined ||
      (!t.skill && !t.paused && validNewChapter(t.newChapter))) &&
    (t.draftEdit === undefined ||
      (!t.skill &&
        !t.paused &&
        !!t.draftEdit &&
        Number.isSafeInteger(t.draftEdit.revision) &&
        t.draftEdit.revision > 0 &&
        typeof t.draftEdit.previous === "string" &&
        !!t.draftEdit.previous.trim() &&
        t.draftEdit.previous.length <= chapterDraftLimit &&
        typeof t.draftEdit.initialQuestion === "string" &&
        typeof t.draftEdit.manual === "boolean")) &&
    (t.decisions === undefined ||
      (Array.isArray(t.decisions) &&
        t.decisions.length <= maxToolSteps &&
        t.decisions.every(
          (x) => typeof x === "string" && !!x.trim() && x.length <= 6400,
        )))
  );
}

// Inherit only session metadata. A new turn must never reuse another
// question's approvals, removed state or data from another thread.
export function newTurn(
  runs: { turn?: AgentTurn }[],
  thread: string,
  question: string,
  decisions: string[] = [],
): AgentTurn {
  const prior = runs.find(
    (r) => r.turn?.thread === thread && !r.turn.removed,
  )?.turn;
  return {
    thread,
    question,
    group: prior?.group,
    title: prior?.title,
    pinned: prior?.pinned,
    decisions: decisions.length ? decisions : undefined,
  };
}
