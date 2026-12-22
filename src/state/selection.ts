import { signal } from "nsh";
import { snapshot, write } from "../core/library";
import type { Session } from "./session";
import type { Run } from "../core/writing";
export function createSelection({ c, edit, b, ready, access }: Session) {
  type Range = {
    chapter: ReturnType<typeof c>;
    body: string;
    start: number;
    end: number;
    restored?: boolean;
  };
  const range = signal<Range | null>(null);
  const draft = signal<Range | null>(null);
  // A side panel still needs the selection after the menu has closed.
  // Remounts and geometry changes can report the same span again.
  const dismissed = signal<Range | null>(null);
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
  function mark(
    { start, end }: { start: number; end: number },
    restored = false,
  ) {
    const original = valid(range());
    // A newly mounted editor may echo the same restored selection. A new
    // manual selection must go back to the ordinary formatting controls.
    if (
      original?.restored &&
      original.start === Math.min(start, end) &&
      original.end === Math.max(start, end)
    )
      return;
    const prior = dismissed();
    if (
      prior &&
      (prior.chapter !== c() ||
        prior.body !== c().body ||
        prior.start !== Math.min(start, end) ||
        prior.end !== Math.max(start, end))
    )
      dismissed.set(null);
    range.set({
      chapter: c(),
      body: c().body,
      start: Math.min(start, end),
      end: Math.max(start, end),
      ...(restored ? { restored: true } : {}),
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
      !access.actionLocked() &&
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
    caret: () => {
      const r = range();
      return r &&
        r.chapter === c() &&
        r.body === c().body &&
        r.start >= 0 &&
        r.end <= r.body.length
        ? r
        : null;
    },
    selected: () => !!valid(range()),
    showMenu: () => dismissed.set(null),
    hideMenu: () => dismissed.set(valid(range())),
    menuHidden: () => !!valid(dismissed()),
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
