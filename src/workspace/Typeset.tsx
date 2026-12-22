import { createRichTypewriter } from "./Typewriter";
import { avoidMatch, matchScroll } from "../core/findPlacement";
import { plainSelection, richSpan, textBlocks } from "../core/textBlocks";
import {
  RichEditor,
  clearNodes,
  selectAll,
  unsetAllMarks,
  toggleWrap,
  toggleList,
  setTextSelection,
  type RichCommand,
  type RichEditorRef,
} from "nsh/base";
import {
  cleanup,
  computed,
  effect,
  fontScale,
  windowSize,
  signal,
  Text,
  View,
} from "nsh";
import { Action, dark } from "../ui/Action";
import { sameJson, snapshot } from "../core/library";
import type { ApplicationState } from "../state/application";
import { FormatButton, marks, type Formatting } from "./SelectionTools";
import { draftHistory } from "./DraftHistory";
import { colors } from "./Skin";
import { cleanDocument } from "../core/richFormat";
import {
  draftAnnotations,
  highlightMatches,
  indentParagraphs,
  openRichDraft,
  type InlineDraft,
} from "./RichDraft";

const commands = [
  ...marks,
  ["一级标题", "heading", 1],
  ["二级标题", "heading", 2],
  ["三级标题", "heading", 3],
  ["正文", "paragraph"],
  ["引用", "blockquote"],
  ["项目符号", "bulletList"],
  ["编号", "orderedList"],
] as const;

type TypesetProps = {
  position?: import("./WritingPosition").EditorPosition;
  onScroll?: (event: {
    offset: { y: number };
    contentSize: { height: number };
    size: { height: number };
  }) => void;
  app: ApplicationState;
  formatting: Formatting;
  inline?: InlineDraft;
  focusLine?: import("./FocusLine").FocusLine;
};
export function Typeset(p: TypesetProps) {
  if (p.inline) return TypesetHost(p);
  // A background writer can advance to this chapter with the formatting
  // panel already open. Recreate its native editor on external replacements
  // only, keeping the undo history of edits made through this same batch.
  const history = draftHistory(p.app);
  const batch = computed<InlineDraft["batch"]>((previous) =>
    previous?.current() ? previous : history.beginFormatting(),
  );
  return (
    <Each of={[batch()]} key={(current) => current}>
      {(current) => <TypesetHost {...p} batch={current()} />}
    </Each>
  );
}
function TypesetHost(p: TypesetProps & { batch?: InlineDraft["batch"] }) {
  const app = p.app;
  const target = app.session.c();
  const inline = p.inline;
  const history = draftHistory(app);
  const batch = inline?.batch ?? p.batch ?? history.beginFormatting();
  const locked = () => app.workflow.contentLocked(target);
  const canPolish = () => !app.workflow.actionLocked(target);
  const initialMark = p.formatting.takeMark();
  const session = openRichDraft(target);
  if (!session && inline) {
    queueMicrotask(inline.fallback);
    return null;
  }
  if (!session)
    return (
      <View class="gap-3">
        <Text style={{ color: colors(app).ink }}>
          本章格式无法完整载入。原文与格式已保留，请返回正文。
        </Text>
        <Action label="返回正文" run={() => p.formatting.finish(null)} />
      </View>
    );
  const editor = session;
  p.focusLine?.attach(editor);
  let mounted = true;
  cleanup(() => {
    mounted = false;
    app.closing.composing.set(false);
    if (inline) inline.blur();
    editor.dispose();
  });
  const initial = editor.getJSON();
  const caret = app.assistant.selection.caret();
  const range =
    inline && (initialMark || caret?.restored || app.desk.prefs().typewriter)
      ? caret
      : app.assistant.selection.current();
  const span = range
    ? richSpan(initial, target.body, range.start, range.end, true)
    : inline
      ? richSpan(
          initial,
          target.body,
          target.body.length,
          target.body.length,
          true,
        )
      : null;
  if (span) editor.run(setTextSelection(span.from, span.to));
  let previous = initial,
    started = false;
  // Keep one plain/native offset map for the document revision. Moving the
  // selection should not parse the chapter or walk its marked runs again.
  let blocks: ReturnType<typeof textBlocks> | undefined;
  const projection = () => (blocks ??= textBlocks(previous, target.body));
  const updateIndent = indentParagraphs(app, editor, projection);
  const selectedMatch = inline
    ? highlightMatches(app, editor, projection)
    : null;
  // Keep the platform indicator in the gutter clipped outside the text
  // column. Its width is returned as padding so wrapping stays unchanged.
  const scrollable = signal(false);
  const gutter = () => (inline?.centered() && scrollable() ? 12 : 0);
  const annotations = inline ? draftAnnotations(app, editor, projection) : null;
  const revision = signal(0);
  let source: "key" | "paste" | undefined;
  let historyTransaction = false;
  editor.on("transaction", (event) => {
    const { docChanged, origin } = event as {
      docChanged?: boolean;
      origin?: string;
    };
    if (docChanged) {
      historyTransaction = origin === "history";
      source =
        origin === "input" ? "key" : origin === "paste" ? "paste" : undefined;
    }
  });
  let scrollY = 0,
    scrollLimit = 0;
  let viewport: import("nsh").ViewRef | undefined;
  let host: RichEditorRef | undefined;
  const following =
    inline &&
    createRichTypewriter(app, inline.viewport, () => {
      const head = editor.selection.head;
      if (!host || !mounted || !batch.current() || head === undefined) return;
      const point = editor.coordsAtPos(head) as {
        y: number;
        height: number;
      } | null;
      if (!point || point.height <= 0) return;
      return {
        bottom: point.y + point.height,
        offset: scrollY,
        scroll: (y: number) => host?.setScrollOffset({ x: 0, y }),
      };
    });
  if (inline)
    effect(() => {
      const hit = app.find.jumpTarget();
      if (!hit || hit.chapter !== target) return;
      let cancelled = false;
      const valid = () =>
        !cancelled &&
        mounted &&
        !!host &&
        batch.current() &&
        app.find.visible() &&
        !app.closing.composing();
      requestAnimationFrame(() => {
        if (!valid()) return;
        const span = richSpan(previous, target.body, hit.start, hit.end, true);
        if (!span) return;
        host!.scrollToPosition(span.from, { block: "center", animated: false });
        requestAnimationFrame(async () => {
          const frame = await viewport?.measure();
          if (!valid() || app.find.pending()) return;
          const popup = app.find.placement();
          type Point = { x: number; y: number; height: number };
          const head = editor.pageCoordsAtPos(span.from) as Point | null;
          const tail = editor.pageCoordsAtPos(span.to) as Point | null;
          if (!popup || !head || !tail) return;
          const height = Math.min(
            head.height,
            Math.round(app.desk.prefs().fontSize * 1.44),
          );
          const line = {
            left: head.x,
            top: head.y + Math.round((head.height - height) / 2),
            width:
              tail.y === head.y
                ? Math.max(1, tail.x - head.x)
                : windowSize().width - head.x,
            height,
          };
          if (frame && scrollLimit > 0) {
            const y = matchScroll(popup, line, {
              top: frame.pagePosition.y,
              height: frame.bounds.size.height,
              scroll: scrollY,
              limit: scrollLimit,
            });
            if (y !== undefined) {
              if (Math.abs(y - scrollY) > 0.5)
                host!.setScrollOffset({ x: 0, y });
              return;
            }
          }
          const next = avoidMatch(popup, line, windowSize());
          if (next) app.find.origin.set(next);
        });
      });
      return () => {
        cancelled = true;
      };
    });
  // When the viewport moves, NSH does not emit a new selection event.
  // Refresh only the suggestion geometry, without touching cursor history.
  function positionSuggestion() {
    if (
      !inline ||
      !mounted ||
      !batch.current() ||
      !app.copilot.available() ||
      !app.copilot.focused()
    )
      return;
    const { head, anchor } = editor.selection;
    if (head === undefined || head !== anchor) return;
    const pt = editor.coordsAtPos(head) as {
      x: number;
      y: number;
      height: number;
    } | null;
    app.copilot.point.set(
      pt ? { x: pt.x, y: pt.y - scrollY, height: pt.height } : null,
    );
  }
  function syncSelection() {
    if (!inline || !mounted || !batch.current()) return;
    const selection = editor.selection;
    const plain = plainSelection(projection(), target.body, selection, true);
    app.assistant.selection.mark(plain ?? { start: 0, end: 0 });
    app.copilot.selection(plain?.start ?? -1, plain?.end ?? -1);
    if (!plain) return;
    app.paper.mark(plain.start);
    p.position?.mark(plain.start);
    if (selection.head === undefined) return;
    // Quick pick follows the end of the range even when selected backwards.
    const end = Math.max(selection.anchor ?? selection.head, selection.head);
    const point = editor.coordsAtPos(end) as {
      x: number;
      y: number;
      height: number;
    } | null;
    if (point) {
      const height = Math.min(point.height, app.desk.prefs().fontSize * 1.2);
      app.wordLibrary.setCaret(
        {
          x: point.x,
          y: point.y - scrollY + (point.height - height) / 2,
          height,
        },
        inline.origin,
      );
      if (plain.start !== plain.end) return;
      if (app.copilot.available())
        app.copilot.point.set({
          x: point.x,
          y: point.y - scrollY,
          height: point.height,
        });
      app.paper.pulse(point.x, point.y - scrollY, point.height);
      inline.feedback.caret(point.x, point.y - scrollY, point.height);
    }
  }
  function refresh() {
    if (mounted) revision.update((n) => n + 1);
  }
  function active(name: string, level?: number) {
    revision();
    if (
      name === "paragraph" &&
      (editor.isActive("blockquote") || editor.isActive("listItem"))
    )
      return false;
    return editor.isActive(name, level ? { level } : undefined);
  }
  function save(fromHistory = historyTransaction) {
    if (!mounted || !batch.current() || locked()) return;
    refresh();
    const doc = editor.getJSON();
    const input = source;
    source = undefined;
    historyTransaction = false;
    if (sameJson(previous, doc)) return;
    previous = doc;
    blocks = undefined;
    const body = editor.textBetween(undefined, undefined, "\n");
    if (!body && !target.body && !target.formatted) return;
    // Undoing all native transactions must restore a plain chapter as plain,
    // including the original history object identities and its redo stack.
    const reverted =
      editor.undoDepth === 0 &&
      editor.redoDepth > 0 &&
      body === batch.original.body &&
      sameJson(initial, doc);
    const changed = body !== target.body;
    if (changed) inline?.feedback.input(body, input, following?.limit());
    // Paragraph layout and find decorations are view-only. Ordinary input
    // on an unformatted manuscript still uses its normal auto-save policy.
    const plain =
      inline &&
      changed &&
      !target.formatted &&
      !target.rich &&
      doc.content?.every(
        (p) =>
          p.type === "paragraph" &&
          !p.marks?.length &&
          Object.values(p.attrs ?? {}).every((v) => v == null) &&
          (p.content ?? []).every((n) => n.type === "text" && !n.marks?.length),
      );

    batch.save(
      () => {
        if (
          !plain &&
          (!started || (inline && !changed && !fromHistory)) &&
          target.body
        )
          snapshot(target);
        started = true;
        if (changed)
          app.manuscript.writeManual(
            target,
            body,
            input,
            plain ? undefined : doc,
          );
        if (reverted) {
          target.formatted = batch.original.formatted;
          target.rich = batch.original.rich;
        } else if (!changed) {
          target.formatted = { body, doc };
          target.rich = doc;
        }
      },
      inline ? { depth: editor.undoDepth, history: fromHistory } : undefined,
    );
    if (!changed && inline) app.copilot.cancel();
    if (changed) p.position?.edited();
    if (changed && input) app.challenge.input();
    updateIndent(input === "key");
    syncSelection();
    if (changed && inline) {
      if (input === "key" && !app.closing.composing() && !fromHistory) {
        following?.typed();
        app.copilot.schedule(positionSuggestion);
      } else {
        following?.cancel();
        app.copilot.cancel();
      }
    }
  }
  // Read-only chapters still support selection, scrolling and find navigation.
  const inactive = () =>
    !mounted || app.closing.composing() || !batch.current();
  const blocked = () => inactive() || locked();
  function run(command: RichCommand) {
    if (blocked()) return;
    editor.run(command);
    save(command.command === "undo" || command.command === "redo");
    editor.focus();
  }
  function clean() {
    if (blocked()) return;
    const cleaned = cleanDocument(previous);
    if (!sameJson(previous, cleaned)) {
      editor.setContent(cleaned);
      save();
    }
    editor.focus();
  }
  function apply(name: string, level?: number) {
    if (name === "clear") run(unsetAllMarks());
    else if (name === "paragraph") run(clearNodes());
    else if (name === "heading")
      run({ command: "setBlockType", name, attrs: { level } });
    else if (name === "blockquote") run(toggleWrap(name));
    else if (name === "bulletList" || name === "orderedList")
      run(toggleList(name, "listItem"));
    else run({ command: "toggleMark", name });
  }
  function finish(polish = false) {
    if (app.closing.composing() || (polish && !canPolish())) return;
    save();
    const range = batch.current()
      ? plainSelection(projection(), target.body, editor.selection)
      : null;
    p.formatting.finish(range);
    if (polish && range) app.cards.shortcut(false);
  }
  function selected() {
    revision();
    const s = editor.selection;
    return s.type === "all" || (s.type === "text" && s.anchor !== s.head);
  }
  function disabled(direction: "undo" | "redo") {
    revision();
    return (
      blocked() ||
      (direction === "undo" ? !editor.undoDepth : !editor.redoDepth)
    );
  }
  if (inline) {
    cleanup(
      history.attach({
        current: batch.current,
        available: (direction) => !disabled(direction),
        move: (direction) => run({ command: direction }),
      }),
    );
    cleanup(p.formatting.attach({ current: batch.current, active, apply }));
  }
  // Restore a valid plain selection before applying its one-shot command.
  if (initialMark && span) apply(initialMark);
  // RichEditor lacks Input's allowFontScaling. Cancel the UI multiplier
  // only for text metrics. Insets, paragraph gaps and widgets are points.
  const manuscriptSize = (points: number) => points / fontScale();
  // AppKit rounds the paragraph text box up to a whole point. Apply the
  // fraction in the gap so consecutive lines stay on the Retina grid.
  const paragraphMargin = () => {
    const line = app.desk.lineHeight();
    return (app.desk.prefs().paragraphGap ? line : 0) + line - Math.ceil(line);
  };
  const heading = (scale: number) => ({
    fontSize: manuscriptSize(Math.round(app.desk.prefs().fontSize * scale)),
    lineHeight: manuscriptSize(Math.round(app.desk.lineHeight() * scale)),
    fontWeight: 700,
    marginBottom: app.desk.lineHeight() / 2,
  });
  const field = () => (
    <RichEditor
      testID={inline ? "draft" : "richDraft"}
      autoFocus={!!inline && !!initialMark}
      ref={(ref) => {
        host = ref;
        inline?.attach({
          paragraphTop: (y) => {
            if (!mounted || !batch.current()) return;
            const pos = editor.posAtCoords({ x: 2, y });
            if (pos == null) return;
            const block = editor.resolve(pos) as {
              start: number;
              parent: string;
            };
            if (block.parent !== "paragraph" || block.start < 1) return;
            const rect = editor.nodeRect(block.start - 1) as {
              y: number;
            } | null;
            return rect?.y;
          },
          selectionBox: (start, end) => {
            if (inactive()) return;
            const span = richSpan(previous, target.body, start, end, true);
            if (!span) return;
            type Point = import("../core/selectionPlacement").SelectionPoint;
            const first = editor.coordsAtPos(span.from) as Point | null;
            const last = editor.coordsAtPos(span.to) as Point | null;
            // NSH reports the full line including leading. Match the glyph
            // box used by the source editor for its ten-point gap.
            const glyph = (pt: Point) => {
              const height = Math.min(
                pt.height,
                app.desk.prefs().fontSize * 1.2,
              );
              return {
                x: pt.x,
                y: pt.y - scrollY + (pt.height - height) / 2,
                height,
              };
            };
            if (first && last)
              return { first: glyph(first), last: glyph(last) };
          },
          restoreViewport: (at, y) => {
            if (inactive() || !inline || app.find.visible()) return;
            const span = richSpan(previous, target.body, at, at, true);
            if (!span || editor.selection.head !== span.from) return;
            const pt = editor.coordsAtPos(span.from) as {
              y: number;
              height: number;
            } | null;
            if (!pt) return;
            // Keep a short insertion stationary. For long suggestions,
            // expose the new caret instead of restoring it off screen.
            const top = Math.max(
              0,
              Math.min(pt.y, Math.max(y, pt.y + pt.height - inline.viewport())),
            );
            ref.setScrollOffset({ x: 0, y: top });
          },
          scrollTo: (y) => {
            if (!inactive()) ref.setScrollOffset({ x: 0, y });
          },
          focus: () => {
            if (!inactive()) ref.focus();
          },
          setSelection: (start, end) => {
            if (inactive()) return;
            const next = richSpan(previous, target.body, start, end, true);
            if (!next) return;
            ref.setSelection(next.from, next.to);
            ref.scrollToPosition(
              next.from,
              app.find.visible()
                ? { block: "center", animated: false }
                : undefined,
            );
          },
        });
      }}
      onScroll={(event) => {
        if (mounted) annotations?.scroll(event.offset.y);
        scrollY = event.offset.y;
        scrollLimit = Math.max(0, event.contentSize.height - event.size.height);
        if (inline && mounted && batch.current()) {
          positionSuggestion();
          scrollable.set(scrollLimit > 0);
          p.onScroll?.(event);
        }
      }}
      onFocus={inline?.focus}
      onBlur={() => {
        following?.cancel();
        inline?.blur();
      }}
      class="flex-1"
      style={{ marginRight: -gutter() }}
      editor={editor}
      editable={batch.current() && !locked()}
      placeholder={locked() ? "" : "开始写作"}
      bubbleMenuPlacement="bottom"
      onChange={() => save()}
      onSelectionChange={() => {
        refresh();
        syncSelection();
      }}
      onCompositionChange={(e) => {
        if (mounted && batch.current() && !locked()) {
          app.closing.composing.set(e.composing);
          if (e.composing) {
            following?.cancel();
            app.challenge.input();
            p.position?.cancel();
            inline?.feedback.reset();
          } else p.position?.edited();
        }
      }}
      bubbleMenu={
        !inline && canPolish() && selected() && app.desk.prefs().quickPolish ? (
          <View class="bg-[#fffdf8] dark:bg-[#38312a] rounded-lg border border-[#97857550] p-1">
            <FormatButton label="润色选区 · 先预览" run={() => finish(true)} />
          </View>
        ) : null
      }
      styles={{
        selection: {
          backgroundColor: selectedMatch?.()
            ? "#00000000"
            : colors(app).selection,
        },
        marks: {
          bold: { fontWeight: 700 },
          italic: { fontStyle: "italic" },
          underline: { textDecorationLine: "underline" },
          strike: { textDecorationLine: "line-through" },
          link: { textDecorationLine: "underline", color: colors(app).accent },
          code: { backgroundColor: "#988e7e20" },
        },
        nodes: {
          heading: heading(1.1),
          "heading[level=1]": heading(1.6),
          "heading[level=2]": heading(1.35),
          "heading[level=3]": heading(1.2),
          orderedList: { paddingLeft: 32 },
          bulletList: { paddingLeft: 24 },
          paragraph: {
            marginBottom: paragraphMargin(),
          },
          blockquote: {
            borderLeftWidth: 3,
            borderLeftColor: dark() ? "#87bdb0" : "#507f70",
            paddingLeft: 16,
            marginVertical: 6,
            backgroundColor: dark() ? "#1c3634" : "#ecf1e8",
            color: dark() ? "#bdded4" : "#31564d",
          },
        },
        content: {
          paddingRight: gutter(),
          paddingTop: inline?.bodyTop(),
          paddingBottom: inline
            ? inline.footer() + (following?.gap() ?? 0)
            : undefined,
          textAlign: app.desk.prefs().alignMode,
          fontSize: manuscriptSize(app.desk.prefs().fontSize),
          // In NSH 0.10.1 on macOS an indent widget can push a one-line
          // paragraph just over the integer boundary (29 -> 30, but two
          // lines stay 58). Keep the height just below the rounding edge
          // instead of shortening the gap after every wrapped paragraph.
          lineHeight: manuscriptSize(
            app.desk.lineHeight() -
              (app.desk.prefs().firstLineIndent ? 0.00001 : 0),
          ),
          letterSpacing: app.desk.prefs().fontSize * 0.05,
          fontFamily: app.fonts.family() || undefined,
          fontWeight: app.desk.prefs().fontBold ? 700 : 400,
          color: app.desk.prefs().fontColor || colors(app).ink,
        },
      }}
    />
  );
  if (inline)
    return (
      <View
        class="flex-1"
        testID="formattedDraft"
        ref={(ref) => {
          viewport = ref;
        }}
        onMouseEnter={(e) =>
          annotations?.move(e.pagePosition.x, e.pagePosition.y)
        }
        onMouseMove={(e) =>
          annotations?.move(e.pagePosition.x, e.pagePosition.y)
        }
        onMouseLeave={() => annotations?.leave()}
      >
        {field()}
      </View>
    );
  return (
    <View class="flex-1 gap-2">
      <View class="flex-row items-center gap-2">
        <Text
          class="flex-1 text-sm line-clamp-1"
          style={{ color: colors(app).secondary }}
        >
          {locked() ? "自动生文中 · 只读　" : ""}
          {target.volume}　/　{target.title}　·　排版
        </Text>
        <Action
          compact
          label="撤销"
          disabled={disabled("undo")}
          run={() => run({ command: "undo" })}
        />
        <Action
          compact
          label="重做"
          disabled={disabled("redo")}
          run={() => run({ command: "redo" })}
        />
        <Action
          compact
          label="完成排版"
          tone="primary"
          disabled={app.closing.composing()}
          run={() => finish()}
        />
      </View>
      <View
        class="flex-row flex-wrap items-center gap-1 p-1 rounded-lg border border-[#988e7e30]"
        style={{ backgroundColor: colors(app).surface }}
      >
        {commands.map(([label, name, level]) => (
          <FormatButton
            label={label}
            selected={active(name, level)}
            disabled={blocked()}
            run={() => apply(name, level)}
          />
        ))}
        <FormatButton label="一键排版" disabled={blocked()} run={clean} />
        <FormatButton
          label="全选"
          disabled={inactive()}
          run={() => {
            editor.run(selectAll());
            editor.focus();
          }}
        />
        <FormatButton
          label="清除格式"
          disabled={blocked()}
          run={() => apply("clear")}
        />
      </View>
      {field()}
    </View>
  );
}
