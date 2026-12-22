import { reviewColors } from "./RewriteReview";
import { colors } from "./Skin";
import { dark } from "../ui/Action";
import { cleanup, computed, effect, signal, untracked, windowSize } from "nsh";
import {
  RichEditorPlugin,
  createRichEditor,
  StarterKit,
  type RichNodeJSON,
  type RichDecoration,
  type RichEditorSession,
} from "nsh/base";
import { sensitiveRanges, sensitiveSpans } from "../core/lexicon";
import {
  atPosition,
  entityWindow,
  type EntitySpan,
} from "../core/entityHighlights";
import { activeFormat } from "../core/library";
import { needsRichView, retainedFormat } from "../core/richFormat";
import type { textBlocks } from "../core/textBlocks";
import type { ApplicationState } from "../state/application";
import { draftHistory } from "./DraftHistory";
import type { createTypingFeedback } from "./TypingEffects";

type Batch = ReturnType<ReturnType<typeof draftHistory>["beginFormatting"]>;
export type DraftRef = {
  paragraphTop?(y: number): number | undefined;
  scrollTo?(y: number): void;
  restoreViewport?(at: number, y: number): void;
  selectionBox?(
    start: number,
    end: number,
  ): import("../core/selectionPlacement").SelectionBox | undefined;
  focus(): void;
  setSelection(start: number, end: number): void;
};
export type InlineDraft = {
  batch: Batch;
  bodyTop: () => number;
  footer: () => number;
  viewport: () => number;
  centered: () => boolean;
  attach: (ref: DraftRef) => void;
  fallback: () => void;
  focus: () => void;
  blur: () => void;
  origin: () => { x: number; y: number };
  feedback: ReturnType<typeof createTypingFeedback>;
};

// Keep one mounted session for its own edits. Switching chapters, restoring
// a version, replacing and outside undo all invalidate its document identity.
export function inlineBatch(app: ApplicationState, requested: () => boolean) {
  const history = draftHistory(app);
  const refused = signal<ReturnType<typeof app.session.c> | null>(null);
  // Probe at chapter open and after committing the first paragraph break.
  // A native edit on an already mounted document keeps the same batch.
  const current = computed(app.session.c);
  const paragraphBreak = signal(0);
  const paragraphs = computed(() => {
    paragraphBreak();
    const c = current();
    return (
      !c.rich &&
      c.body.length <= 150000 &&
      c.body.includes("\n") &&
      c.body.split("\n", 2001).length <= 2000
    );
  });
  // Decide once per chapter opening. Swapping editors in the middle of
  // a typing session can interrupt composition and undo grouping.
  const hasRisk = computed(() => {
    const target = current();
    return untracked(
      () =>
        !target.rich &&
        target.body.length <= 150000 &&
        sensitiveRanges(target.body, app.desk.prefs(), 1).length > 0,
    );
  });
  // Check the size once when enabling the mode or opening a chapter.
  // Crossing the threshold during a keystroke must not replace the editor.
  const typewriter = computed(() => {
    if (!app.desk.prefs().typewriter) return false;
    const chapter = current();
    return (
      chapter.body.length <= 150000 &&
      chapter.body.split("\n", 2001).length <= 2000
    );
  });
  // Removing the last visible name must not unmount a chapter that is
  // already being edited, which would drop its scroll position and undo stack.
  const annotated = computed<ReturnType<typeof current> | null>((last) => {
    const chapter = current();
    if (last === chapter) return chapter;
    return !chapter.rich && app.entities.index().groups.size ? chapter : null;
  });
  const batch = computed<Batch | null>((previous) => {
    const chapter = app.session.c();
    const reviewing =
      !!app.rewriteReview.active() &&
      chapter.body.length <= 150000 &&
      chapter.body.split("\n", 2001).length <= 2000;
    if (!reviewing && app.desk.plainDraft()) return null;
    if (refused() === chapter) return null;
    // Use transient native decorations for plain drafts as well. Do not
    // migrate an IME composition or persist a marked document on search.
    const searching =
      app.find.visible() && !!app.find.query() && chapter.body.length <= 150000;
    const needsNames = annotated() === chapter;
    // Opening a phone alongside a draft must keep paragraph layout, marks
    // and the native undo stack. Typeset can now follow via setScrollOffset.
    const paragraphHost =
      typewriter() || paragraphs() || needsNames || hasRisk();
    if (
      previous?.current() &&
      (reviewing ||
        paragraphHost ||
        searching ||
        activeFormat(chapter) ||
        requested())
    )
      return previous;
    if ((reviewing || searching || paragraphHost) && !app.closing.composing())
      return history.beginFormatting();
    if (requested()) return history.beginFormatting();
    const format = activeFormat(chapter);
    if (!format) return null;
    try {
      if (needsRichView(format.doc, chapter.body))
        return history.beginFormatting();
    } catch {
      // A malformed legacy document can still be read through its plain body.
    }
    return null;
  });
  // Keep one real Input mounted for an unsupported chapter. Re-probing on
  // every key would tear down its focus and any unfinished IME composition.
  effect(() => {
    if (
      refused() &&
      (refused() !== app.session.c() ||
        (app.desk.plainDraft() && !app.rewriteReview.active()))
    )
      refused.set(null);
  });
  return {
    batch,
    fallback: () => refused.set(app.session.c()),
    checkParagraphs: () => paragraphBreak.update((n) => n + 1),
  };
}

function plainDocument(body: string): RichNodeJSON {
  return {
    type: "doc",
    content: body.split("\n").map((text) => ({
      type: "paragraph",
      content: text ? [{ type: "text", text }] : [],
    })),
  };
}
const sensitiveKey = "sensitive-terms";
const entityKey = "lore-names";
const reviewKey = "ai-review";
const findKey = "find-matches";
const indentKey = "paragraph-indent";
export function openRichDraft(
  target: ReturnType<ApplicationState["session"]["c"]>,
) {
  const format = activeFormat(target);
  let editor;
  try {
    editor = createRichEditor({
      extensions: [StarterKit.configure({ trailingNode: false })],
      plugins: [
        new RichEditorPlugin(indentKey),
        new RichEditorPlugin(entityKey),
        new RichEditorPlugin(sensitiveKey),
        new RichEditorPlugin(findKey),
        new RichEditorPlugin(reviewKey),
      ],
      doc: format?.doc ?? plainDocument(target.body),
    });
    if (
      editor.textBetween(undefined, undefined, "\n") === target.body &&
      (!format || retainedFormat(format.doc, editor.getJSON()))
    )
      return editor;
  } catch {
    // An imported schema can include nodes, attributes or marks NSH cannot represent.
  }
  editor?.dispose();
}

// NSH 0.10.1 ignores textIndent on rich nodes. A negative-side inline
// decoration occupies two em before the caret, never in JSON or copied text.
export function indentParagraphs(
  app: ApplicationState,
  editor: RichEditorSession,
  projection: () => ReturnType<typeof textBlocks>,
) {
  const width = computed(() =>
    app.desk.prefs().firstLineIndent ? app.desk.prefs().fontSize * 2 : 0,
  );
  let previous: ReturnType<typeof textBlocks> = [];
  function update(typing = false) {
    const size = width();
    const blocks = size ? projection() : [];
    // The editor maps negative-side widgets through ordinary insertions.
    // Send them again only for layout changes, structural edits or paste.
    const before = previous;
    previous = blocks;
    if (
      typing &&
      blocks.length === before.length &&
      blocks.every(({ node }, i) => node.type === before[i].node.type)
    )
      return;
    editor.setDecorations(
      indentKey,
      blocks
        .filter(({ node }) => node.type === "paragraph")
        .map(({ position }) => ({
          from: position,
          kind: "widget",
          widget: indentKey,
          side: -1,
          spec: { class: "w-[" + size + "px] h-px" },
        })),
    );
  }
  effect(() => {
    width();
    untracked(() => update());
  });
  return update;
}

// Block positions include container boundaries. Search counts only the
// plain text and one newline between blocks. Walk both sequences once.
function decorations(
  blocks: ReturnType<typeof textBlocks>,
  offsets: number[],
  active: number,
  size: number,
  accent: string,
  night: boolean,
  selected: string,
) {
  const out: RichDecoration[] = [];
  // A chapter of repeated single characters must not flood the host bridge.
  const first = Math.max(0, Math.min(active - 1000, offsets.length - 2000));
  let i = first;
  for (const b of blocks) {
    const end = b.offset + b.text.length;
    while (i < offsets.length && i < first + 2000 && offsets[i] < end) {
      if (offsets[i] >= b.offset && offsets[i] + size <= end) {
        const from = b.position + offsets[i] - b.offset;
        out.push({
          kind: "inline",
          from,
          to: from + size,
          attrs: {
            class:
              "bg-[" +
              (i === active && selected
                ? selected
                : accent +
                  (i === active
                    ? night
                      ? "8c"
                      : "73"
                    : night
                      ? "4d"
                      : "38")) +
              "]",
          },
        });
      }
      i++;
    }
    if (i >= offsets.length || i >= first + 2000) break;
  }
  return out;
}
export function highlightMatches(
  app: ApplicationState,
  editor: RichEditorSession,
  projection: () => ReturnType<typeof textBlocks>,
) {
  let reviewing = false;
  effect(() => {
    const range = app.rewriteReview.active();
    const active = range && app.session.c().body === range.body;
    if (!active && !reviewing) return;
    reviewing = !!active;
    const { highlight } = reviewColors(app);
    untracked(() => {
      const marks: RichDecoration[] = [];
      if (active && range)
        for (const block of projection()) {
          const from = Math.max(block.offset, range.start);
          const to = Math.min(block.offset + block.text.length, range.end);
          if (to > from)
            marks.push({
              kind: "inline",
              from: block.position + from - block.offset,
              to: block.position + to - block.offset,
              attrs: { class: "bg-[" + highlight + "] underline" },
            });
        }
      editor.setDecorations(reviewKey, marks);
    });
  });
  // The original persistent selection overrides the active search tint.
  // Render a single background when both refer to exactly the same range.
  const selected = computed(() => {
    const at = app.find.offsets()[app.find.index()];
    if (at === undefined) return "";
    const range = app.assistant.selection.current();
    return range &&
      range.start === at &&
      range.end === at + app.find.query().length
      ? colors(app).selection
      : "";
  });
  let showing = false;
  effect(() => {
    const offsets = app.find.offsets(),
      active = app.find.index(),
      size = app.find.query().length;
    if (!offsets.length && !showing) return;
    showing = offsets.length > 0;
    const night = dark(),
      accent = night ? "#d76a48" : colors(app).accent,
      background = selected();
    untracked(() =>
      editor.setDecorations(
        findKey,
        showing
          ? decorations(
              projection(),
              offsets,
              active,
              size,
              accent,
              night,
              background,
            )
          : [],
      ),
    );
  });
  return selected;
}

type Box = { x: number; y: number; height: number };
export function draftAnnotations(
  app: ApplicationState,
  editor: RichEditorSession,
  projection: () => ReturnType<typeof textBlocks>,
) {
  const m = app.entities;
  let spans: EntitySpan[] = [];
  let painted: { first: number; after: number } | undefined;
  let offset = 0,
    frame: number | undefined;
  function paint(first: number, after: number) {
    if (painted?.first === first && painted.after === after) return;
    painted = { first, after };
    editor.setDecorations(
      entityKey,
      spans.slice(first, after).map(({ from, to, group }) => ({
        kind: "inline" as const,
        from,
        to,
        attrs: {
          class:
            group.cards[0].kind === "角色"
              ? "bg-[#d9770629] underline"
              : "bg-[#14b8a624] underline",
        },
      })),
    );
  }
  // Keep native decorations close to the viewport. Hit testing and the
  // projection use document positions, including paragraph boundaries.
  function schedule() {
    if (spans.length <= 1024 || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (spans.length <= 1024) return;
      const height = windowSize().height;
      const top = editor.posAtCoords({ x: 2, y: Math.max(0, offset - height) });
      const bottom = editor.posAtCoords({ x: 2, y: offset + height * 2 });
      const { first, after } = entityWindow(
        spans,
        Math.max(0, (top ?? 0) - 256),
        (bottom ?? Infinity) + 256,
      );
      paint(first, after);
    });
  }
  cleanup(() => cancelAnimationFrame(frame));
  effect(() => {
    windowSize();
    app.fonts.family();
    app.desk.prefs().fontSize;
    app.desk.lineHeight();
    app.desk.prefs().paragraphGap;
    app.desk.prefs().firstLineIndent;
    untracked(schedule);
  });
  function scroll(y: number) {
    if (offset !== y) m.hide();
    offset = y;
    schedule();
  }
  const draft = computed(() => app.session.c().body);
  const format = computed(() => activeFormat(app.session.c()));
  effect(() => {
    const index = m.index();
    draft();
    format();
    untracked(() => {
      const old = spans;
      spans = [];
      if (index.groups.size) {
        // Match actual text leaves. A different inline mark splits a run.
        for (const { position, node } of projection()) {
          let pos = position;
          for (const leaf of node.content ?? []) {
            if (leaf.text)
              for (const hit of index.scan(leaf.text, pos)) spans.push(hit);
            pos += leaf.text?.length ?? 1;
          }
        }
      }
      if (!old.length && !spans.length) return;
      m.hide();
      painted = undefined;
      if (spans.length <= 1024) paint(0, spans.length);
      else schedule();
    });
  });
  const warningColor = computed(() => colors(app).danger.fill);
  let shown = false;
  effect(() => {
    draft();
    format();
    const words = app.desk.sensitive().words;
    const color = warningColor();
    untracked(() => {
      if (!words.length && !shown) return;
      const list: RichDecoration[] = [];
      if (words.length)
        for (const block of projection()) {
          let pos = block.position;
          for (const leaf of block.node.content ?? []) {
            if (leaf.text)
              for (const { start, end } of sensitiveSpans(leaf.text, words)) {
                list.push({
                  kind: "inline",
                  from: pos + start,
                  to: pos + end,
                  attrs: {
                    class:
                      "underline decoration-wavy decoration-[" +
                      color +
                      "] decoration-[1.5px] underline-offset-4",
                  },
                });
              }
            pos += leaf.text?.length ?? 1;
          }
        }
      shown = !!list.length;
      editor.setDecorations(sensitiveKey, list);
    });
  });
  cleanup(m.hide);
  function move(x: number, y: number) {
    if (
      !spans.length ||
      app.closing.composing() ||
      app.navigation.section() ||
      app.palette.visible() ||
      app.find.pending() ||
      app.wordLibrary.visible()
    ) {
      m.hide();
      return;
    }
    const pos = editor.posAtPageCoords({ x, y });
    const caret =
      pos === null ? null : (editor.pageCoordsAtPos(pos) as Box | null);
    const item =
      pos === null
        ? undefined
        : atPosition(spans, caret && x < caret.x ? pos - 1 : pos);
    if (!item) {
      m.leave();
      return;
    }
    const start = editor.pageCoordsAtPos(item.from) as Box | null;
    const end = editor.pageCoordsAtPos(item.to) as Box | null;
    if (!start || !end) {
      m.leave();
      return;
    }
    // Native hit testing clamps to the nearest caret, including empty margins.
    const single = start.y === end.y;
    const first = single ? start : (editor.pageCoordsAtPos(pos!) as Box | null);
    if (
      !first ||
      y < first.y - 2 ||
      y > first.y + first.height + 2 ||
      (y < start.y + start.height && x < start.x - 1) ||
      (y >= end.y && x > end.x + 1)
    ) {
      m.leave();
      return;
    }
    m.show(item.group, {
      left: first.x,
      top: first.y,
      right: single ? end.x : first.x + 2,
      bottom: first.y + first.height,
    });
  }
  return { move, leave: m.leave, hide: m.hide, scroll };
}
