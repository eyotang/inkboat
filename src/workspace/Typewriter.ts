import { cleanup, computed, effect, signal, type ScrollRef } from "nsh";
import { bottomGap, followCaret } from "../core/typewriter";
import type { ApplicationState } from "../state/application";

// The outer Scroll exposes an offset for ordinary Input and supplies the
// blank space below the caret when the typewriter baseline is enabled.
export function createTypewriter(app: ApplicationState, bodyTop: () => number) {
  const { c } = app.session;
  const ratio = computed(() => app.desk.prefs().typewriter);
  const viewport = signal(0),
    content = signal(0);
  let scroll: ScrollRef | undefined;
  let offset = 0,
    bottom = 0;
  let frame: number | undefined;
  let chapter = c(),
    enabled = !!ratio();
  function cancel() {
    cancelAnimationFrame(frame);
    frame = undefined;
  }
  cleanup(cancel);
  function go(y: number) {
    scroll?.scrollTo({ y, animated: false });
    offset = y;
  }
  effect(() => {
    if (chapter === c() && enabled === !!ratio()) return;
    cancel();
    chapter = c();
    enabled = !!ratio();
    bottom = 0;
    if (!chapter.body) content.set(0);
    offset = 0;
    scroll?.scrollTo({ y: 0, animated: false });
  });
  function typed(appended = false) {
    if (!ratio() || app.closing.composing()) return;
    cancel();
    const target = c();
    // Let the input's updated content size and caret reach the scroll view.
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (target !== c() || !ratio() || app.closing.composing()) return;
      // A fast run of keystrokes can arrive before the host expands the
      // input. In that case the old caret is clamped to the old viewport.
      const next = followCaret(
        offset,
        viewport(),
        bodyTop() + content(),
        appended ? bodyTop() + content() : bottom,
        ratio(),
      );
      if (next > offset) go(next);
    });
  }
  return {
    go,
    ratio,
    viewport,
    content,
    cancel,
    typed,
    attach(ref: ScrollRef) {
      scroll = ref;
      offset = 0;
    },
    offset(y: number) {
      offset = Math.max(0, y);
    },
    height: () => content() + bottomGap(viewport(), ratio()),
    caret(y: number, height: number) {
      const moved = bottom !== y + height;
      bottom = y + height;
      if (moved && !ratio() && viewport() > 0 && height > 0) {
        if (y < offset) go(Math.max(0, y));
        else if (bottom > offset + viewport()) go(bottom - viewport());
      }
      return y - offset;
    },
  };
}

// RichEditor owns its scroll view. Read the actual laid-out caret after a
// native keystroke, so wrapping, paragraph gaps and marks all count.
export function createRichTypewriter(
  app: ApplicationState,
  viewport: () => number,
  measure: () =>
    | { bottom: number; offset: number; scroll: (y: number) => void }
    | undefined,
) {
  const ratio = computed(() => app.desk.prefs().typewriter);
  const gap = () => bottomGap(viewport(), ratio());
  const limit = () => (ratio() ? viewport() * (ratio() / 100) : undefined);
  let frame: number | undefined;
  function cancel() {
    cancelAnimationFrame(frame);
    frame = undefined;
  }
  cleanup(cancel);
  function typed() {
    cancel();
    if (!ratio() || app.closing.composing()) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!ratio() || app.closing.composing() || !viewport()) return;
      const rect = measure();
      if (!rect) return;
      const target = followCaret(
        rect.offset,
        viewport(),
        rect.bottom,
        rect.bottom,
        ratio(),
      );
      if (target > rect.offset) rect.scroll(target);
    });
  }
  let enabled = !!ratio();
  effect(() => {
    const next = !!ratio();
    if (!next) cancel();
    else if (!enabled) typed();
    enabled = next;
  });
  return { typed, cancel, gap, limit };
}
