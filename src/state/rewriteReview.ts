import { effect, signal } from "nsh";
import { snapshot } from "../core/library";
import {
  beginReview,
  trackReview,
  rewriteCredit,
  applyCredit,
  type ReviewRange,
} from "../core/rewriteReview";
import type { Run } from "../core/writing";
import type { Navigation } from "./navigation";
import type { Session } from "./session";
import type { Selection } from "./selection";

export type BeginRewrite = (replay: (undo: boolean) => void) => {
  current(): boolean;
  save(change: () => void): boolean;
};

export function createRewriteReview(
  session: Session,
  nav: Navigation,
  selection: Selection,
) {
  const { ready, access, b, c } = session;
  type Pending = {
    range: ReviewRange;
    chapter: ReturnType<typeof c>;
    owner: ReturnType<typeof b>;
    restore: (r: ReviewRange) => boolean;
  };
  const pending = signal<Pending | null>(null);
  function live() {
    const item = pending();
    if (
      !item ||
      !ready() ||
      nav.shelf() ||
      item.owner !== b() ||
      item.chapter !== c() ||
      access.actionLocked()
    )
      return null;
    const range = trackReview(item.range, item.chapter);
    return range === item.range ? item : range ? { ...item, range } : null;
  }
  effect(() => {
    const item = live();
    if (item !== pending()) pending.set(item);
  });
  function show(run: Run, begin: BeginRewrite) {
    const selected = selection.current();
    if (
      !ready() ||
      !selected ||
      access.actionLocked() ||
      pending() ||
      nav.shelf()
    )
      return false;
    const { chapter, start, end } = selected,
      owner = b();
    const range = beginReview(chapter, start, end, run.output);
    if (!range) return false;
    const now = new Date(),
      credit = rewriteCredit(range.original, run.output, now);
    const batch = begin((undo) => applyCredit(chapter, credit, !undo));
    const prior = {
      history: chapter.history,
      formats: chapter.formats,
      versionMeta: chapter.versionMeta,
      restoredMark: chapter.restoredMark,
    };
    let initialHistory = prior.history;
    function restore(r: ReviewRange) {
      const unchanged = batch.current();
      // Discard is a separate undoable replacement in the source editor.
      // It does not add a permanent snapshot if there was no other edit.
      const step = begin((undo) => applyCredit(chapter, credit, undo));
      return step.save(() => {
        Object.assign(chapter, r.before, { edited: Date.now(), listen: 0 });
        applyCredit(chapter, credit, false);
        const index = owner.runs.indexOf(run);
        if (index !== -1) owner.runs.splice(index, 1);
        if (unchanged && chapter.history === initialHistory)
          Object.assign(chapter, prior);
      });
    }
    const saved = batch.save(() => {
      snapshot(chapter, "划词替换前", now.getTime());
      initialHistory = chapter.history;
      Object.assign(chapter, {
        body: range.body,
        rich: range.rich,
        formatted: range.formatted,
        edited: now.getTime(),
        listen: 0,
      });
      applyCredit(chapter, credit, true);
      run.applied = true;
      owner.runs.unshift(run);
    });
    if (!saved) return false;
    selection.mark({ start: range.end, end: range.end });
    pending.set({ range, chapter, owner, restore });
    return true;
  }
  function finish(discard: boolean) {
    const item = live();
    if (!item) return;
    const r = item.range;
    if (discard && !item.restore(r)) return;
    pending.set(null);
    const at = discard ? r.start + r.original.length : r.end;
    selection.mark({ start: at, end: at });
    return at;
  }
  return { show, active: () => pending()?.range ?? null, finish };
}
