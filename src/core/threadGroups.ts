import type { Run } from "./writing.ts";
export type ThreadGroup = { name: string; collapsed?: boolean };
export const validThreadGroup = (value: unknown): value is string =>
  typeof value === "string" &&
  !!value &&
  value === value.trim() &&
  value.length <= 40 &&
  !/[\r\n\0]/.test(value);

export function validateThreadGroups(groups?: ThreadGroup[]) {
  if (groups === undefined) return;
  const names = new Set<string>();
  if (!Array.isArray(groups)) throw Error("对话分组目录异常");
  for (const group of groups) {
    if (
      !group ||
      !validThreadGroup(group.name) ||
      names.has(group.name) ||
      (group.collapsed !== undefined && typeof group.collapsed !== "boolean")
    )
      throw Error("对话分组目录异常");
    names.add(group.name);
  }
}

// An author can ask for an existing generated draft to be replaced. In
// that case the question is now the author's, even if the draft began as
// a task event. Local edits keep the original platform question.
export function threadEvent(turn: Run["turn"]) {
  if (turn?.draftEdit && turn.question !== turn.draftEdit.initialQuestion)
    return;
  return turn?.event;
}

// Session lists are newest first. Never use a platform instruction as
// the conversation title when the triggering question is still available.
export function threadTitles(rows: Run[]) {
  const originals = new Map<string, string>();
  for (const { turn } of rows)
    if (turn && !threadEvent(turn) && turn.question)
      originals.set(turn.thread, turn.question);
  return (turn: NonNullable<Run["turn"]>) =>
    turn.title ||
    (threadEvent(turn) ? originals.get(turn.thread) : turn.question) ||
    "新对话";
}

export type ThreadHit = {
  run: Run;
  field: "标题" | "分组" | "提问" | "任务" | "回复" | "确认";
  excerpt: string;
};

function excerpt(value: string, term: string) {
  const i = value.toLowerCase().indexOf(term);
  if (i < 0) return "";
  const start = Math.max(0, i - 22),
    end = Math.min(value.length, i + term.length + 42);
  const fragment = value
    .slice(start, end)
    .replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, "")
    .replace(/\s+/g, " ");
  return (start ? "…" : "") + fragment + (end < value.length ? "…" : "");
}

// The directory contains one result per thread. Match titles first, and
// retain the actual turn for a body match even when it is on another branch.
export function threadSearch(rows: Run[], query: string, group: string) {
  const term = query.trim().toLowerCase(),
    hits = new Map<string, ThreadHit>();
  for (const run of rows) {
    const turn = run.turn;
    if (!turn || hits.has(turn.thread) || (group && turn.group !== group))
      continue;
    if (!term) {
      hits.set(turn.thread, { run, field: "标题", excerpt: "" });
      continue;
    }
    const event = threadEvent(turn);
    const candidates: [ThreadHit["field"], string][] = [
      ["标题", turn.title || ""],
      event ? ["任务", event.label] : ["提问", turn.question],
      ["回复", run.output],
      ["分组", turn.group || ""],
    ];
    for (const value of turn.decisions ?? []) candidates.push(["确认", value]);
    for (const [field, value] of candidates) {
      const text = excerpt(value, term);
      if (text) {
        hits.set(turn.thread, { run, field, excerpt: text });
        break;
      }
    }
  }
  return [...hits.values()].sort(
    (a, b) =>
      Number(b.field === "标题") - Number(a.field === "标题") ||
      Number(!!b.run.turn?.pinned) - Number(!!a.run.turn?.pinned),
  );
}
