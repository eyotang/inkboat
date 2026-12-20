import { signal } from "nsh";
import { snapshot, write } from "../core/library";
import type { Session } from "./session";
import type { Run } from "../core/writing";
export function createSelection({ c, edit, b, ready }: Session) {
  type Range = {
    chapter: ReturnType<typeof c>;
    body: string;
    start: number;
    end: number;
  };
  const range = signal<Range | null>(null);
  const draft = signal<Range | null>(null);
  const attached = new WeakMap<Run, Range>();
  const valid = (r: Range | null | undefined) =>
    r &&
    r.chapter === c() &&
    r.body === c().body &&
    r.start >= 0 &&
    r.start < r.end &&
    r.end <= r.body.length
      ? r
      : null;
  function mark({ start, end }: { start: number; end: number }) {
    range.set({
      chapter: c(),
      body: c().body,
      start: Math.min(start, end),
      end: Math.max(start, end),
    });
  }
  function next(word: string) {
    if (!word) return;
    const body = c().body;
    let i = body.indexOf(word, valid(range())?.end ?? 0);
    if (i === -1) i = body.indexOf(word);
    if (i < 0) return;
    const found = { start: i, end: i + word.length };
    mark(found);
    return found;
  }
  function capture() {
    const r = valid(range());
    draft.set(r);
    return r ? r.body.slice(r.start, r.end) : c().body;
  }
  function remember(run: Run, r: Range | null) {
    if (r && ["润色", "扩写", "纠错", "自定义"].includes(run.task))
      attached.set(run, r);
  }
  function canReplace(run: Run | null) {
    return (
      !!run &&
      !run.applied &&
      b().runs.includes(run) &&
      !!valid(attached.get(run))
    );
  }
  function replace(run: Run | null) {
    if (!run || !ready() || !canReplace(run)) return false;
    const r = attached.get(run)!;
    edit(() => {
      snapshot(r.chapter);
      write(
        r.chapter,
        r.body.slice(0, r.start) + run.output + r.body.slice(r.end),
        new Date(),
        true,
      );
      run.applied = true;
    });
    draft.set(null);
    return true;
  }
  return {
    selected: () => !!valid(range()),
    current: () => valid(range()),
    mark,
    next,
    capture,
    remember,
    canReplace,
    replace,
    reset: () => draft.set(null),
    target: (input: string) => {
      const r = valid(draft());
      return r && r.body.slice(r.start, r.end) === input ? r : null;
    },
  };
}
export type Selection = ReturnType<typeof createSelection>;
