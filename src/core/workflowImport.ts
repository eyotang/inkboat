import type { Library } from "./library.ts";
import { normalizeWorkflowVolume } from "./workflowVolume.ts";
import { parseChapterBeats } from "./workflowPlanning.ts";

type Owner = Library["books"][number];
type Row = Record<string, unknown>;
const object = (v: unknown): Row =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const text = (v: unknown) => (typeof v === "string" ? v : "");
function detailText(expanded: unknown) {
  if (Array.isArray(object(expanded).beats)) {
    try {
      return parseChapterBeats(JSON.stringify(expanded));
    } catch {
      // Invalid legacy beats stay in the original payload for round-trips.
    }
  }
  return "";
}

// A transferred book can have editor summaries, user notes and an entirely
// unrelated planMeta. Only a workflow marker can turn it into a writing plan.
export function restoreWorkflow(
  book: Owner,
  source: Row,
  volumes: Row[],
  chapters: Row[],
) {
  const instruction = object(source.globalInstruction);
  const id = instruction.workflowRunId;
  const own = object(instruction.inkboatWorkflow);
  const marked =
    (typeof id === "number" || typeof id === "string") &&
    Number.isSafeInteger(Number(id)) &&
    Number(id) !== 0;
  if (
    !marked &&
    own.version !== 1 &&
    !chapters.some((c) => c.workflowStatus === "incomplete")
  )
    return;
  const groups = volumes.map((v) => {
    const base = { title: text(v.title), summary: text(v.summary) };
    const meta = object(v.planMeta);
    try {
      const volume = normalizeWorkflowVolume({ ...meta, ...base });
      return { ...volume, title: base.title };
    } catch {
      // Preserve the opaque payload in legacy.volumes even if this edition
      // cannot interpret its ranges. Never infer a target from bad metadata.
      return base;
    }
  });
  const config = own.version === 1 ? own : {};
  book.prosePlan = {
    targetWords: text(config.targetWords),
    chapterTargetWords: text(config.chapterTargetWords),
    perspective: text(config.perspective) || book.profile?.perspective || "",
    settings: "",
    volumes: groups,
  };
  for (const [index, c] of book.chapters.entries()) {
    const row = chapters[index],
      meta = object(row.planMeta);
    const pending = row.workflowStatus === "incomplete";
    c.workflowIncomplete = pending;
    if (!pending && !c.prosePlan && !meta.expandedOutline) continue;
    const source = meta.outlineSource;
    const detail = detailText(meta.expandedOutline);
    c.prosePlan = {
      ...c.prosePlan,
      summary: text(row.summary) || text(object(meta.source).summary),
      expanded: !!detail,
      detail,
      ...(source === "user" || source === "volume_ai" || source === "phase_a"
        ? { outlineSource: source }
        : {}),
    };
    // The legacy exporter wraps even an unwritten chapter in a one-paragraph
    // document. Only unwrap an exact empty, attribute-free placeholder.
    const doc = c.rich;
    if (
      pending &&
      c.body === "" &&
      doc?.type === "doc" &&
      Object.keys(doc).every((k) => k === "type" || k === "content") &&
      Array.isArray(doc.content) &&
      doc.content.length <= 1 &&
      doc.content.every(
        (p) =>
          p?.type === "paragraph" &&
          Object.keys(p).every((k) => k === "type" || k === "content") &&
          (p.content === undefined ||
            (Array.isArray(p.content) && p.content.length === 0)),
      )
    ) {
      c.rich = null;
      c.formatted = null;
    }
  }
}
export function workflowInstruction(book: Owner) {
  if (!book.prosePlan) return {};
  const { targetWords, chapterTargetWords, perspective } = book.prosePlan;
  // Never invent a local run ID. The destination may already own that run.
  return {
    globalInstruction: {
      inkboatWorkflow: {
        version: 1,
        targetWords,
        chapterTargetWords,
        perspective,
      },
    },
  };
}
export function workflowChapter(
  c: Owner["chapters"][number],
  previous: Row | undefined,
  index: number,
) {
  const plan = c.prosePlan;
  if (!plan) return {};
  const prior = object(previous?.planMeta);
  const status = previous?.workflowStatus;
  const fresh = !previous || !Object.keys(previous).length;
  const state =
    c.workflowIncomplete === true ||
    (fresh &&
      c.workflowIncomplete !== false &&
      !c.body &&
      !c.rich &&
      !c.formatted &&
      !c.step)
      ? { workflowStatus: "incomplete" }
      : status === "incomplete" && c.body
        ? { workflowStatus: null }
        : {};
  const changedDetail =
    plan.detail.trim() !== detailText(prior.expandedOutline);
  const changedSource =
    plan.outlineSource && plan.outlineSource !== prior.outlineSource;
  if (!changedDetail && !changedSource && (!fresh || plan.planMeta))
    return state;
  return {
    ...state,
    planMeta: {
      ...(fresh
        ? {
            workflowPlanIndex: index + 1,
            outlineSource: "volume_ai",
            source: { title: c.title, summary: plan.summary },
          }
        : prior),
      ...plan.planMeta,
      ...(plan.outlineSource ? { outlineSource: plan.outlineSource } : {}),
      ...(changedDetail
        ? {
            expandedOutline: plan.detail.trim()
              ? expandedOutline(plan.detail)
              : null,
          }
        : {}),
    },
  };
}
function expandedOutline(detail: string) {
  const beats = detail
    .split("\n")
    .map((s) => s.trim().replace(/^\d+\.\s+/, ""))
    .filter(Boolean);
  const endHook = beats.at(-1)?.startsWith("章末钩子：")
    ? beats.pop()!.slice(5)
    : "";
  return { beats, endHook };
}
