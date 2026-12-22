import { View, Text, signal, computed, cleanup, effect, untracked } from "nsh";
import type { RichEditorSession } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  focusMask,
  paragraphAt,
  plainBlock,
  type FocusBox,
} from "../core/paperLayout";
import { colors } from "./Skin";

// The focused paragraph is a display effect, never an edit or a mark in the
// user's manuscript. Keep its coordinates in document space while scrolling.
export function createFocusLine(app: ApplicationState, bodyTop: () => number) {
  const { prefs } = app.desk,
    chapter = computed(app.session.c);
  const enabled = computed(() => prefs().focusMode);
  const width = signal(0);
  const lineHeight = app.desk.lineHeight;
  const rich = signal<RichEditorSession | null>(null);
  const bounds = signal<FocusBox | null>(null);
  function attach(editor: RichEditorSession) {
    rich.set(editor);
    let frame: number | undefined;
    let mounted = true;
    function update() {
      if (!mounted || frame !== undefined || !enabled()) return;
      // Let NSH lay out the new block after a split, paste or width change.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!mounted || !enabled() || rich() !== editor) return;
        const head = editor.selection.head;
        if (head === undefined) return bounds.set(null);
        const position = editor.resolve(head) as {
          start: number;
          depth: number;
        };
        const block =
          position.depth > 0
            ? (editor.nodeRect(position.start - 1) as FocusBox | null)
            : null;
        const box = block ?? (editor.coordsAtPos(head) as FocusBox | null);
        if (!box || !(box.height > 0)) return bounds.set(null);
        const current = bounds();
        if (box.y !== current?.y || box.height !== current.height)
          bounds.set({ y: box.y, height: box.height });
      });
    }
    editor.on("selectionUpdate", update);
    editor.on("update", update);
    effect(() => {
      if (!enabled()) return;
      width();
      lineHeight();
      app.fonts.family();
      prefs().fontSize;
      prefs().fontBold;
      prefs().paragraphGap;
      prefs().firstLineIndent;
      untracked(update);
    });
    cleanup(() => {
      mounted = false;
      cancelAnimationFrame(frame);
      if (rich() === editor) {
        caretY.set(null);
        rich.set(null);
        bounds.set(null);
      }
    });
  }

  // The plain Input exposes only a caret rectangle. Ask native text layout
  // to measure just the current paragraph, using the very same wrap settings.
  const caretY = signal<{
    owner: ReturnType<typeof chapter>;
    y: number;
  } | null>(null);
  // Selection can arrive before onChange for paste and IME commits. Keep
  // the position tied to the chapter, not the previous text revision.
  const head = signal<{
    owner: ReturnType<typeof chapter>;
    end: number;
  } | null>(null);
  const paragraph = computed(() => {
    if (!enabled() || rich()) return null;
    const selection = head();
    return paragraphAt(
      app.session.c().body,
      selection?.owner === chapter() ? selection.end : 0,
    );
  });
  const text = computed(() => {
    const value = paragraph()?.text;
    // Short paragraphs are already a single row. Avoid layout probes while
    // entering the first few characters or when the feature is disabled.
    return value &&
      width() &&
      ((value.length + 2) * prefs().fontSize * 2 >= width() ||
        value.includes("\t"))
      ? value
      : "";
  });
  const prefix = computed(() => {
    const offset = paragraph()?.offset ?? 0;
    return offset && offset < text().length ? text().slice(0, offset) : "";
  });
  // Input can report a restored selection before its first caret rectangle.
  // Measure the preceding rows only until the first native caret event.
  const preceding = computed(() => {
    const row = paragraph(),
      selection = head();
    if (!row || selection?.owner !== chapter() || caretY()?.owner === chapter())
      return "";
    const body = chapter().body;
    const start = Math.min(body.length, selection.end) - row.offset;
    return start > 0 ? body.slice(0, start) + " " : "";
  });
  const beforeHeight = signal(0);
  const height = signal(0),
    above = signal(0);
  const rect = computed(() => {
    if (!enabled()) return null;
    let box = bounds();
    if (!rich()) {
      const point = caretY();
      const full = text() ? height() : 0;
      box = plainBlock(
        point?.owner === chapter()
          ? point.y
          : preceding()
            ? Math.max(0, beforeHeight() - lineHeight())
            : 0,
        lineHeight(),
        full,
        point?.owner !== chapter()
          ? 0
          : prefix()
            ? above()
            : paragraph()?.offset
              ? full
              : 0,
      );
    }
    return box
      ? {
          y: box.y + (rich() ? 0 : bodyTop()) - app.paper.scrollY(),
          height: box.height,
        }
      : null;
  });
  return {
    attach,
    rect,
    text,
    width,
    prefix,
    preceding,
    beforeHeight,
    height,
    above,
    mask: () => {
      const box = rect();
      return box ? focusMask(box) : undefined;
    },
    layout: (w: number) => width.set(w),
    select(end: number) {
      head.set({ owner: chapter(), end });
    },
    caret(y: number, height: number) {
      if (height <= 0) return;
      const current = caretY();
      if (current?.y !== y || current.owner !== chapter())
        caretY.set({ owner: chapter(), y });
    },
  };
}

export type FocusLine = ReturnType<typeof createFocusLine>;
export function FocusStripe(p: { app: ApplicationState; line: FocusLine }) {
  const { prefs } = p.app.desk;
  const { rect, text, prefix } = p.line;
  const probe = (read: () => string, set: (n: number) => void) => (
    <Text
      allowFontScaling={false}
      accessible={false}
      class="absolute top-0 left-0 opacity-0"
      style={{
        width: p.line.width(),
        fontFamily: p.app.fonts.family() || undefined,
        fontSize: prefs().fontSize,
        lineHeight: p.app.desk.lineHeight(),
        fontWeight: prefs().fontBold ? 700 : 400,
        letterSpacing: prefs().fontSize * 0.05,
        textIndent:
          prefs().firstLineIndent && !p.app.session.c().body.includes("\n")
            ? "2em"
            : 0,
      }}
      onLayout={(e) => set(e.bounds.size.height)}
    >
      {read()}
    </Text>
  );
  return (
    <View
      class="absolute inset-0 overflow-hidden"
      style={{ pointerEvents: "none" }}
      accessible={false}
    >
      {rect() ? (
        <View
          testID="focusParagraph"
          style={{
            position: "absolute",
            left: 0,
            top: rect()!.y,
            width: 3,
            height: rect()!.height,
            backgroundColor: colors(p.app).accent,
          }}
        />
      ) : null}
      {p.line.preceding()
        ? probe(p.line.preceding, p.line.beforeHeight.set)
        : null}
      {text() ? probe(text, p.line.height.set) : null}
      {prefix() ? probe(prefix, p.line.above.set) : null}
    </View>
  );
}
