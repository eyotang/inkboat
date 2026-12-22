import { rewriteFormat, type chapter } from "./library.ts";
import { retainedFormat } from "./richFormat.ts";
import { recordWords } from "./net.ts";
import { dayKey } from "./rankHistory.ts";
import { wordCounts } from "./wordCount.ts";

type Chapter = ReturnType<typeof chapter>;
export type DraftVersion = Pick<Chapter, "body" | "rich" | "formatted">;
export type ReviewRange = DraftVersion & {
  start: number;
  end: number;
  original: string;
  before: DraftVersion;
};

export function replacement(
  before: DraftVersion,
  start: number,
  end: number,
  text: string,
) {
  const doc = rewriteFormat(before, start, end, text);
  if (doc === null) return null;
  const body = before.body.slice(0, start) + text + before.body.slice(end);
  return { body, rich: doc ?? null, formatted: doc ? { body, doc } : null };
}

export function beginReview(
  c: DraftVersion,
  start: number,
  end: number,
  output: string,
): ReviewRange | null {
  if (start < 0 || end <= start || end > c.body.length || !output.trim())
    return null;
  const before = { body: c.body, rich: c.rich, formatted: c.formatted };
  const result = replacement(before, start, end, output);
  if (!result || result.body === c.body) return null;
  return {
    ...result,
    before,
    start,
    end: start + output.length,
    original: c.body.slice(start, end),
  };
}

// Rebase both versions through an edit outside the proposal. A replacement
// crossing the highlight, a second style change, or an ambiguous repeated
// string must never let a later Discard overwrite an author's own edit.
export function trackReview(
  r: ReviewRange,
  current: DraftVersion,
): ReviewRange | null {
  const { body, rich, formatted } = current;
  if (body === r.body)
    return rich === r.rich && formatted === r.formatted ? r : null;
  let left = 0,
    right = 0;
  const n = Math.min(body.length, r.body.length);
  while (left < n && body[left] === r.body[left]) left++;
  while (
    right < n &&
    body[body.length - 1 - right] === r.body[r.body.length - 1 - right]
  )
    right++;
  const before = right >= r.body.length - r.start,
    after = left >= r.end;
  if (before === after) return null;
  const a = before ? Math.min(left, n - right) : left;
  const suffix = before ? right : Math.min(right, n - left);
  const b = r.body.length - suffix,
    insert = body.slice(a, body.length - suffix);
  const delta = before ? body.length - r.body.length : 0;
  const shift = before ? 0 : r.before.body.length - r.body.length;
  const rollback = replacement(r.before, a + shift, b + shift, insert);
  if (!rollback) return null;
  const start = r.start + delta,
    end = r.end + delta;
  if (rich || r.rich) {
    const reapplied = replacement(
      rollback,
      start,
      start + r.original.length,
      body.slice(start, end),
    );
    if (!rich || !reapplied?.rich || !retainedFormat(reapplied.rich, rich))
      return null;
  }
  if (rollback.body !== body.slice(0, start) + r.original + body.slice(end))
    return null;
  return {
    before: rollback,
    original: r.original,
    start,
    end,
    body,
    rich,
    formatted,
  };
}

// A history replay is not typing. Charge and refund only this operation's
// positive differences, on the day of generation, in both word count modes.
export function rewriteCredit(original: string, output: string, now: Date) {
  const before = wordCounts(original),
    after = wordCounts(output);
  return {
    day: dayKey(now),
    all: Math.max(0, after.wordCount - before.wordCount),
    text: Math.max(0, after.textWordCount - before.textWordCount),
  };
}
export function applyCredit(
  c: Chapter,
  credit: ReturnType<typeof rewriteCredit>,
  add: boolean,
) {
  const { day, all, text } = credit;
  if (add) return recordWords(c, day, all, text, true);
  function undo(row: Chapter["textStats"], amount: number) {
    if (!row?.aiDays || !amount) return;
    const delta = Math.min(amount, row.aiDays[day] ?? 0, row.days[day] ?? 0);
    if (!delta) return;
    row.days[day] -= delta;
    row.aiDays[day] -= delta;
  }
  undo(c, all);
  undo(c.textStats, text);
}
