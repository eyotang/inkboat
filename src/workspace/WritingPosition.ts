import { cleanup, computed, effect, untracked } from "nsh";
import type { ApplicationState } from "../state/application";
import type { DraftRef } from "./RichDraft";

// The native Input may survive a chapter switch, while a rich host can be
// replaced within the same chapter. A deferred callback must verify both.
export function createEditorPosition(
  app: ApplicationState,
  host: () => DraftRef | undefined,
  scroll: (y: number) => void,
  fromFormatting?: ReturnType<ApplicationState["session"]["c"]>,
) {
  const { session, paper, closing, navigation: nav } = app;
  const table = paper.position,
    chapter = computed(session.c);
  type Row = ReturnType<typeof table.chapter>;
  type Draft = ReturnType<typeof chapter>;
  type Active = {
    draft: Draft;
    record: Row;
    body: string;
    pos: number;
    y: number;
    dirty: boolean;
  };
  let active: Active | undefined,
    first = true,
    frame: number | undefined,
    timer: number | undefined;
  const hint = table.hint;
  let clearHint: number | undefined;
  const cancel = () => {
    cancelAnimationFrame(frame);
    frame = undefined;
  };
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!active?.dirty || closing.composing()) return true;
    active.dirty = false;
    if (active.draft.body === active.body)
      active.record.remember(active.pos, active.y);
    return true;
  }
  function queue(edited = false) {
    if (!active) return;
    const again = edited && active.body !== active.draft.body;
    active.body = active.draft.body;
    active.dirty = true;
    if (again) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (timer === undefined) timer = setTimeout(flush, edited ? 160 : 3000);
  }
  function mark(pos: number) {
    if (
      !active ||
      active.draft !== session.c() ||
      closing.composing() ||
      frame !== undefined
    )
      return;
    // Input delivers the new selection before the new value on some hosts.
    // Persist only after both events, once its UTF-16 offset is valid.
    if (pos < 0) return;
    active.pos = pos;
    if (pos > active.draft.body.length) return;
    queue(active.body !== active.draft.body);
  }
  function edited() {
    cancel();
    if (!active || active.draft !== session.c() || closing.composing()) return;
    const at = app.assistant.selection.caret()?.start;
    active.pos = Math.min(active.draft.body.length, at ?? active.pos);
    paper.mark(active.pos);
    queue(true);
  }
  function offset(y: number) {
    const value = Math.max(0, y);
    paper.scrollY.set(value);
    if (
      !active ||
      active.draft !== session.c() ||
      closing.composing() ||
      frame !== undefined ||
      active.y === value
    )
      return;
    active.y = value;
    if (active.body === active.draft.body) queue();
  }
  function remount(field: DraftRef) {
    // Formatting and typewriter changes can replace the native input.
    // Keep the viewport without taking focus from the active control.
    const current = active;
    if (
      !current ||
      current.y <= 0 ||
      frame !== undefined ||
      current.draft !== session.c() ||
      current.body !== current.draft.body ||
      closing.composing() ||
      app.find.visible()
    )
      return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (
        active === current &&
        host() === field &&
        current.draft === session.c() &&
        current.body === current.draft.body &&
        !closing.composing() &&
        !app.find.visible()
      )
        scroll(current.y);
    });
  }
  function switchTo(draft: Draft) {
    if (active?.draft === draft) return;
    cancel();
    flush();
    clearTimeout(clearHint);
    hint.set(false);
    // Returning from the formatting panel remounts the same draft.
    // Its current selection takes priority over the pre-format bookmark.
    const record = table.chapter(session.b(), draft),
      saved = first && draft === fromFormatting ? null : record.read(),
      body = draft.body;
    const notify = first;
    first = false;
    const current = (active = {
      draft,
      record,
      body,
      pos: saved?.pos ?? 0,
      y: saved?.scrollTop ?? 0,
      dirty: false,
    });
    paper.scrollY.set(0);
    if (!saved || app.find.visible()) return;
    const valid = () =>
      active === current &&
      session.c() === draft &&
      body === draft.body &&
      session.ready() &&
      !closing.composing() &&
      !nav.shelf() &&
      !nav.drawer() &&
      !nav.section() &&
      !nav.panel() &&
      !nav.richVisible() &&
      !app.palette.visible() &&
      !app.find.visible() &&
      !app.remote.pending();
    frame = requestAnimationFrame(() => {
      frame = undefined;
      const field = host();
      if (!field || !valid()) return;
      field.focus();
      field.setSelection(saved.pos, saved.pos);
      app.assistant.selection.mark({ start: saved.pos, end: saved.pos });
      paper.mark(saved.pos);
      if (notify && (saved.pos > 0 || saved.scrollTop > 0)) {
        hint.set(true);
        clearHint = setTimeout(() => hint.set(false), 1600);
      }
      if (saved.drifted || !saved.scrollTop) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!valid() || field !== host()) return;
        scroll(saved.scrollTop);
      });
    });
  }
  effect(() => {
    const draft = chapter();
    if (table.ready()) untracked(() => switchTo(draft));
  });
  cleanup(closing.beforeLeave(flush));
  cleanup(() => {
    cancel();
    clearTimeout(clearHint);
    hint.set(false);
    flush();
    active = undefined;
    paper.scrollY.set(0);
  });
  return { cancel, mark, offset, edited, flush, remount };
}
export type EditorPosition = ReturnType<typeof createEditorPosition>;
