import {
  createChapterNavigation,
  ChapterNavigation,
} from "./ChapterNavigation";
import { createTypewriter } from "./Typewriter";
import { createEditorPosition } from "./WritingPosition";
import { createTypingFeedback, TypingEffects } from "./TypingEffects";
import { draftHistory } from "./DraftHistory";
import { inlineBatch, type DraftRef } from "./RichDraft";
import { plainEntities } from "./PlainEntities";
import { PlainSensitiveMarks } from "./PlainSensitiveMarks";
import { Typeset } from "./Typeset";
import { RewriteReview } from "./RewriteReview";
import { SelectionMenu } from "./SelectionMenu";
import { plainBox, type SelectionPoint } from "../core/selectionPlacement";
import { SelectionTools, type Formatting } from "./SelectionTools";
import { inputTracker } from "../core/inputSource";
import { Paper, Pulse } from "./Paper";
import { createFocusLine, FocusStripe } from "./FocusLine";
import { Ghost } from "./Ghost";
import { Suggestion } from "../overlays/Suggestion";
import { Cards } from "../overlays/Cards";
import { ModelTools } from "../overlays/ModelTools";
import {
  Scroll,
  signal,
  cleanup,
  keymap,
  windowSize,
  computed,
  effect,
  type ViewRef,
} from "nsh";
import { Phone } from "../overlays/Panes";
import { expandedDesk } from "./Toolbar";
import { colors } from "./Skin";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { Canvas, View, Text } from "nsh";
import { Input, type InputProps } from "nsh/base";
import { Action } from "../ui/Action";
const draftHint = "开始创作，或按快捷键召唤 AI...";
// NSH's plain text field can still dispatch a hardware-key edit while
// read-only. A rejected native edit must not linger on screen until the
// next accepted change (or become part of that edit after unlocking).
function ManuscriptField(p: InputProps) {
  const reset = signal(0);
  return (
    <Each of={[reset()]} key={(n) => n}>
      {() => (
        <Input
          {...p}
          onChange={(event) => {
            if (!p.readonly) p.onChange?.(event);
            else if (event.value !== p.value) {
              p.onBlur?.();
              reset.update((n) => n + 1);
            }
          }}
        />
      )}
    </Each>
  );
}
function ModelPanel(p: { app: ApplicationState }) {
  return (
    <Scroll class="flex-1">
      <View class="pb-8 gap-2">
        <Action
          label="收起模型草稿"
          run={() => p.app.navigation.section.set("")}
        />
        <ModelTools app={p.app} />
      </View>
    </Scroll>
  );
}
function PhonePanel(p: { app: ApplicationState }) {
  const { app } = p;
  return (
    <View class="flex-1 gap-2">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 font-bold" style={{ color: colors(app).ink }}>
          手机预览
        </Text>
        <Action
          compact
          label="独立预览"
          run={() => app.panes.show("phone", () => <Phone app={app} />)}
        />
        <Action
          compact
          label="收起预览"
          run={() => app.navigation.section.set("")}
        />
      </View>
      {app.panes.message() ? (
        <Text style={{ color: colors(app).ink }}>{app.panes.message()}</Text>
      ) : null}
      <Phone app={app} />
    </View>
  );
}
export function Editor(p: {
  app: ApplicationState;
  formatting: Formatting;
  ordinary: () => boolean;
  pageWidth: () => number;
}) {
  let mounted = true;
  const input = inputTracker();
  const typing = createTypingFeedback(p.app);
  const ready = () => mounted && p.app.session.ready();
  const locked = computed(() => p.app.workflow.contentLocked());
  const actionLocked = computed(() => p.app.workflow.actionLocked());
  const acceptsInput = () => ready() && !locked();
  const titleLocked = () => locked() || !!p.app.session.c().step;
  function setTitle(value: string) {
    if (ready() && !titleLocked()) p.app.manuscript.setChapter("title", value);
  }
  const copilot = p.app.copilot;
  const plainFocused = signal(false);
  let unbind: (() => void) | undefined;
  const history = draftHistory(p.app);
  const { batch, fallback, checkParagraphs } = inlineBatch(
    p.app,
    p.formatting.requested,
  );
  let restoreFocus = false;
  function move(direction: "undo" | "redo") {
    if (!acceptsInput()) return;
    // Undo can cross the boundary between a rich and a plain document.
    // Only a keyboard command from the focused draft transfers focus.
    const previous = draft,
      chapter = c();
    restoreFocus = true;
    history.move(direction);
    queueMicrotask(() => {
      restoreFocus = false;
    });
    const body = chapter.body;
    // AppKit may still be detaching the old text view when attach runs.
    requestAnimationFrame(() => {
      if (
        !acceptsInput() ||
        draft === previous ||
        c() !== chapter ||
        chapter.body !== body ||
        copilot.focused() ||
        p.app.closing.composing() ||
        p.app.wordLibrary.visible() ||
        p.app.find.visible()
      )
        return;
      const range = selection.caret();
      draft?.focus();
      if (range) draft?.setSelection(range.start, range.end);
    });
  }
  function collect(tool: "妙笔" | "灵感") {
    if (
      !p.ordinary() ||
      p.app.wordLibrary.visible() ||
      p.app.remote.pending() ||
      p.app.palette.visible() ||
      !p.app.closing.flush()
    )
      return;
    const selection = p.app.assistant.selection.current();
    if (tool === "灵感" && !selection) return;
    if (tool === "妙笔") {
      if (!p.app.miaobi.reference(true)) return;
    } else if (selection)
      p.app.inspirationPanel.add(
        "#正文片段 " +
          selection.body.slice(selection.start, selection.end).trim(),
      );
    p.app.find.close();
    p.app.writingPanels.show(tool);
  }
  function focus(rich = false) {
    if (!ready()) return;
    plainFocused.set(!rich);
    copilot.focus(true);
    unbind?.();
    unbind = keymap.bind(
      p.app.challenge.bindings({
        ...(rich
          ? {}
          : {
              "mod+b": () => p.formatting.apply("bold"),
              "mod+i": () => p.formatting.apply("italic"),
              "mod+u": () => p.formatting.apply("underline"),
              "mod+shift+s": () => p.formatting.apply("strike"),
            }),
        "mod+l": () => collect("妙笔"),
        "mod+z": () => move("undo"),
        "mod+shift+z": () => move("redo"),
        "mod+y": () => move("redo"),
      }),
      { when: "always", overFocused: true },
    );
  }
  cleanup(() => {
    mounted = false;
    unbind?.();
    copilot.focus(false);
    p.app.closing.composing.set(false);
  });
  let draft: DraftRef | undefined;
  const { b, c } = p.app.session;
  const { wide, section } = p.app.navigation;
  const centered = () => expandedDesk() && (!section() || section() === "历史");
  const titleSize = () => Math.round(p.app.desk.prefs().fontSize * 1.5);
  const titleTop = () => (centered() ? 40 : 6);
  const titleHeight = () => titleSize() + (centered() ? 4 : 6);
  const bodyTop = () =>
    titleTop() + titleHeight() + (centered() ? 30 : expandedDesk() ? 12 : 4);
  const footer = () => (centered() ? 40 : 0);
  const locate = (word: string, offset?: number, keepFocus = false) => {
    if (!ready() || p.app.closing.composing() || !draft) return false;
    if (
      offset !== undefined &&
      (!word ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !c().body.startsWith(word, offset))
    )
      return false;
    const range =
      offset === undefined
        ? p.app.assistant.selection.next(word)
        : { start: offset, end: offset + word.length };
    if (!range) return false;
    navigation.stop();
    position.cancel();
    if (offset !== undefined) p.app.assistant.selection.mark(range);
    if (!keepFocus) draft?.focus();
    draft?.setSelection(range.start, range.end);
    return true;
  };
  cleanup(
    p.app.manuscript.attach({
      focus(restoreCaret) {
        const range = restoreCaret && selection.caret();
        draft?.focus();
        if (range) draft?.setSelection(range.start, range.end);
      },
      transaction: history.replace,
      locate,
      insert(text, kind) {
        if (
          !draft ||
          !text ||
          !ready() ||
          actionLocked() ||
          p.app.session.failed() ||
          !p.app.closing.flush() ||
          p.app.navigation.shelf()
        )
          return false;
        const chapter = c(),
          selection = p.app.assistant.selection;
        const source = chapter.body,
          at = selection.caret();
        const start = at?.start ?? source.length,
          end = at?.end ?? start;
        const next = source.slice(0, start) + text + source.slice(end);
        const cursor = start + text.length;
        copilot.cancel();
        history.input(next, kind ?? "paste", { start, end });
        if (chapter !== c() || c().body !== next) return false;
        selection.mark({ start: cursor, end: cursor });
        position.edited();
        // The word picker still owns native focus until it unmounts.
        const restoreCursor = () => {
          if (
            !acceptsInput() ||
            chapter !== c() ||
            chapter.body !== next ||
            p.app.closing.composing() ||
            p.app.wordLibrary.visible()
          )
            return;
          draft?.focus();
          draft?.setSelection(cursor, cursor);
        };
        queueMicrotask(restoreCursor);
        if (batch())
          requestAnimationFrame(() => {
            if (!copilot.focused() && selection.caret()?.start === cursor)
              restoreCursor();
          });
        return true;
      },
    }),
  );
  const typewriter = createTypewriter(p.app, bodyTop);
  effect(() => {
    // A task can be resumed while the current editor stays mounted. Discard
    // pending input provenance without clearing the author's selection.
    if (!locked()) return;
    input.reset();
    typewriter.cancel();
    typing.reset();
  });
  const focusLine = createFocusLine(p.app, bodyTop);
  const syncPreview = computed(() => p.app.writingPanels.active() === "预览");
  // Plain Input has no scroll-offset API. Share the preview's scroll view
  // so that normal and typewriter drafts use the same coordinates.
  const outer = () => !batch();
  const scrollTo = (y: number) => {
    if (outer()) typewriter.go(y);
    else draft?.scrollTo?.(y);
  };
  const navigation = createChapterNavigation(
    p.app,
    scrollTo,
    typewriter.viewport,
  );
  const formattingReturn = p.formatting.takeReturn();
  const position = createEditorPosition(
    p.app,
    () => draft,
    scrollTo,
    formattingReturn?.chapter,
  );
  const sync = p.app.panes.scroll.connect("editor", scrollTo);
  effect(() => sync.reset());
  let page: ViewRef | undefined;
  let measureId = 0;
  const origin = signal({ x: 0, y: 0 });
  const frame = signal({ top: 0, width: 0, height: 0 });
  const selection = p.app.assistant.selection;
  const bubble = () =>
    p.ordinary() &&
    p.app.desk.prefs().quickPolish &&
    (!p.app.find.visible() ||
      (!!selection.current()?.restored && !p.app.find.jumpTarget())) &&
    !locked();
  const review = p.app.rewriteReview.active;
  const selected = () =>
    !review() &&
    selection.selected() &&
    !p.app.closing.composing() &&
    section() !== "模型草稿";
  const scroll = p.app.paper.scrollY;
  const selectionLayout = signal(0);
  const caret = signal<SelectionPoint>({ x: 0, y: 0, height: 0 });
  let anchor: { at: number; point: SelectionPoint } | undefined;
  function selectionBox() {
    selectionLayout();
    const range = review() ?? selection.current(),
      offset = scroll() - bodyTop();
    if (!range) return;
    if (batch() && draft?.selectionBox) {
      const box = draft.selectionBox(range.start, range.end);
      // Select All spans the outer paragraph boundaries in the source editor.
      // A native selection only measures the first and last pieces of ink.
      if (
        box &&
        !review() &&
        range.start === 0 &&
        range.end === c().body.length &&
        c().body.includes("\n")
      ) {
        const inset = Math.max(
          0,
          (p.app.desk.lineHeight() - box.first.height) / 2,
        );
        return {
          first: { ...box.first, x: 0, y: box.first.y - inset },
          last: {
            ...box.last,
            x: frame().width,
            height: box.last.height + inset,
          },
        };
      }
      return box;
    }
    const prefs = p.app.desk.prefs();
    const box = plainBox(
      range.body,
      range.start,
      range.end,
      caret(),
      anchor,
      frame().width,
      prefs.fontSize * 1.05,
    );
    return {
      first: { ...box.first, y: box.first.y - offset },
      last: { ...box.last, y: box.last.y - offset },
    };
  }
  function moveCaret(at: number) {
    draft?.focus();
    draft?.setSelection(at, at);
    selection.mark({ start: at, end: at });
  }
  cleanup(
    p.app.continuation.attach({
      begin: history.beginFormatting,
      checkParagraphs,
      scroll,
      move(at, viewport) {
        if (!mounted || !acceptsInput()) return;
        position.cancel();
        position.edited();
        moveCaret(at);
        if (viewport !== undefined) {
          const field = draft;
          requestAnimationFrame(() => {
            if (mounted && draft === field && selection.caret()?.start === at)
              field?.restoreViewport?.(at, viewport);
          });
        }
      },
    }),
  );
  let focusedReview = false;
  effect(() => {
    const range = review();
    if (!range) {
      focusedReview = false;
      return;
    }
    if (focusedReview) return;
    focusedReview = true;
    position.cancel();
    position.edited();
    queueMicrotask(() => {
      if (ready() && review() === range && !p.app.closing.composing())
        moveCaret(range.end);
    });
  });
  function dismiss() {
    const range = selection.current();
    if (range) moveCaret(range.end);
  }
  const hintInset = () => {
    const prefs = p.app.desk.prefs();
    return prefs.firstLineIndent ? 2 * prefs.fontSize : 0;
  };
  let restoreSelection =
    formattingReturn && formattingReturn.start !== formattingReturn.end
      ? formattingReturn
      : null;
  let plainCaret:
    | { chapter: ReturnType<typeof c>; start: number; end: number }
    | undefined;
  let deferredBreak: ReturnType<typeof c> | undefined;
  let paragraphFrame: number | undefined;
  cleanup(() => cancelAnimationFrame(paragraphFrame));
  function paragraphBreak(before: string, value: string) {
    if (value.length > 150000 || !value.includes("\n") || before.includes("\n"))
      return;
    const chapter = c();
    // A single native input batch may report a selection before its value
    // and continue dispatching characters after Enter. Let it finish before
    // moving its final UTF-16 selection to the new paragraph editor.
    cancelAnimationFrame(paragraphFrame);
    paragraphFrame = requestAnimationFrame(() => {
      if (
        !acceptsInput() ||
        c() !== chapter ||
        !chapter.body.includes("\n") ||
        batch()
      )
        return;
      if (p.app.closing.composing()) {
        deferredBreak = chapter;
        return;
      }
      const body = chapter.body;
      if (
        plainFocused() &&
        plainCaret?.chapter === chapter &&
        plainCaret.end <= body.length
      )
        restoreSelection = { ...plainCaret, body };
      checkParagraphs();
      if (!batch()) restoreSelection = null;
    });
  }
  // Unlike the rich editor, the plain Input can stay mounted across edits.
  // Restore after its value update without taking focus from the find field.
  effect(() => {
    if (batch()) return;
    const range = selection.caret();
    if (!range?.restored) return;
    const frame = requestAnimationFrame(() => {
      if (
        mounted &&
        !batch() &&
        selection.caret() === range &&
        !p.app.closing.composing()
      )
        draft?.setSelection(range.start, range.end);
    });
    return () => cancelAnimationFrame(frame);
  });
  function attach(ref: DraftRef) {
    if (draft && draft !== ref) position.remount(ref);
    draft = ref;
    const restored = selection.current();
    if (restored?.restored) {
      // An undo creates a fresh editor. Its selection geometry is available
      // only after the first layout, even when the frame size stays the same.
      requestAnimationFrame(() => {
        if (!mounted || draft !== ref || selection.current() !== restored)
          return;
        ref.setSelection(restored.start, restored.end);
        selectionLayout.update((n) => n + 1);
      });
    }
    const range = restoreSelection;
    restoreSelection = null;
    if (range && c() === range.chapter && c().body === range.body) {
      position.cancel();
      ref.focus();
      ref.setSelection(range.start, range.end);
    } else if (restoreFocus) ref.focus();
  }
  function blur() {
    if (mounted && unbind && draft) navigation.lostFocus(draft);
    plainFocused.set(false);
    unbind?.();
    unbind = undefined;
    typewriter.cancel();
    input.reset();
    typing.reset();
    copilot.focus(false);
  }
  const entities = plainEntities(
    p.app,
    bodyTop,
    hintInset,
    typewriter.viewport,
  );
  const EntityMarks = entities.Marks;
  const field = () => (
    <ManuscriptField
      class="flex-1"
      style={{
        fontFamily: p.app.fonts.family() || undefined,
        fontSize: p.app.desk.prefs().fontSize,
        textAlign: p.app.desk.prefs().alignMode,
        fontWeight: p.app.desk.prefs().fontBold ? 700 : 400,
        lineHeight: p.app.desk.lineHeight(),
        letterSpacing: p.app.desk.prefs().fontSize * 0.05,
        selectionColor: colors(p.app).accent + "38",
        // The native plain field ignores textIndent. Give the opening
        // line its inset until paragraph decorations take over.
        paddingLeft: c().body.includes("\n") ? 0 : hintInset(),
        // NSH uses the input's own font and ignores textIndent for placeholders.
        // Keep its accessible name, and paint the empty-page hint separately.
        placeholderColor: centered()
          ? "#00000000"
          : colors(p.app).secondary + "80",
        color: p.app.desk.prefs().fontColor || colors(p.app).ink,
      }}
      multiline
      allowFontScaling={false}
      testID="draft"
      onMouseMove={entities.move}
      onMouseEnter={entities.move}
      onMouseLeave={entities.leave}
      readonly={locked()}
      ref={attach}
      onContentSizeChange={(e) => {
        if (outer()) typewriter.content.set(Math.ceil(e.size.height));
      }}
      onFocus={() => focus()}
      onBlur={blur}
      onPaste={(e) => {
        if (!acceptsInput()) return;
        position.cancel();
        typewriter.cancel();
        input.paste(c(), e.text);
      }}
      onKeyPress={(e) => {
        p.app.challenge.input();
        if (!acceptsInput()) return;
        position.cancel();
        if (e.key === "Backspace") typewriter.typed();
        if (/^(Arrow|Escape|Left|Right|Up|Down)/i.test(e.key)) copilot.cancel();
        else if (e.key !== "Backspace") input.key(c(), e.key);
      }}
      onCompositionChange={(e) => {
        if (acceptsInput()) {
          p.app.closing.composing.set(e.composing);
          if (e.composing) {
            p.app.challenge.input();
            position.cancel();
            typewriter.cancel();
            typing.reset();
            copilot.cancel();
          } else {
            position.edited();
            if (deferredBreak === c()) paragraphBreak("", c().body);
            deferredBreak = undefined;
          }
        }
      }}
      onSelectionChange={(e) => {
        if (!ready()) return;
        copilot.selection(e.start, e.end);
        focusLine.select(e.end);
        const prior = selection.caret();
        if (e.start === e.end) anchor = undefined;
        else if (prior && prior.start === prior.end)
          anchor = { at: prior.start, point: caret() };
        plainCaret = { chapter: c(), start: e.start, end: e.end };
        selection.mark(e);
        p.app.paper.mark(e.start);
        position.mark(e.start);
      }}
      onCaretMove={(e) => {
        const { x } = e.bounds.origin,
          height = e.bounds.size.height,
          y = typewriter.caret(e.bounds.origin.y + bodyTop(), height);
        caret.set({ x, y: e.bounds.origin.y, height });
        focusLine.caret(e.bounds.origin.y, height);
        // Empty native inputs report x = 0. The empty manuscript hint
        // and its picker share the same first-line indentation.
        p.app.wordLibrary.setCaret(
          { x: c().body ? x : Math.max(x, hintInset()), y, height },
          origin,
        );
        if (copilot.available()) copilot.point.set({ x, y, height });
        p.app.paper.pulse(x, y, height);
        typing.caret(x, y, height);
      }}
      placeholder={locked() ? "" : draftHint}
      value={c().body}
      onChange={(e) => {
        if (!acceptsInput()) return;
        const source =
          input.take(c()) ?? (p.app.closing.composing() ? "key" : undefined);
        const appended =
          !!typewriter.ratio() &&
          source === "key" &&
          e.value.length > c().body.length &&
          e.value.startsWith(c().body);
        typing.input(
          e.value,
          source,
          appended
            ? Math.round((typewriter.viewport() * typewriter.ratio()) / 100)
            : undefined,
        );
        const before = c().body;
        history.input(e.value, source);
        if (plainCaret?.chapter === c() && plainCaret.end <= e.value.length)
          selection.mark(plainCaret);
        paragraphBreak(before, e.value);
        position.edited();
        p.app.challenge.input();
        if (source === "key" && !p.app.closing.composing()) {
          typewriter.typed(appended);
          if (!actionLocked()) copilot.schedule();
        } else copilot.cancel();
      }}
    />
  );
  return (
    <View class="flex-1 flex-row justify-center">
      {centered() ? (
        <ChapterNavigation app={p.app} navigation={navigation} />
      ) : null}
      <View
        class="flex-1"
        style={{
          maxWidth: centered() ? p.pageWidth() : undefined,
          marginRight: centered() ? 12 : 0,
        }}
        onLayout={(e) => navigation.margin.set(e.bounds.origin.x)}
      >
        {section() === "参考" && !wide() ? (
          <Cards app={p.app} locate={locate} />
        ) : null}
        {section() === "模型草稿" && !wide() ? (
          <View
            class="overflow-hidden pb-2"
            style={{ height: Math.min(288, windowSize().height - 212) }}
          >
            <ModelPanel app={p.app} />
          </View>
        ) : null}
        {section() === "手机预览" && !wide() ? (
          <View
            class="overflow-hidden pb-2"
            style={{ height: Math.min(475, windowSize().height - 215) }}
          >
            <PhonePanel app={p.app} />
          </View>
        ) : null}
        {section() === "设定" ? (
          <View class="gap-2 pb-4">
            <Text class="dark:text-[#faf7ef]">作品名</Text>
            <Input
              class="h-9"
              placeholder="作品名"
              value={b().name}
              onChange={(e) => p.app.manuscript.setBook("name", e.value)}
            />
            <Text class="dark:text-[#faf7ef]">完整章题</Text>
            <ManuscriptField
              placeholder="含章号的章题"
              value={c().title}
              readonly={titleLocked()}
              onCompositionChange={(e) =>
                p.app.closing.composing.set(e.composing)
              }
              onChange={(e) => {
                p.app.challenge.input();
                setTitle(e.value);
              }}
            />
            <Text class="dark:text-[#faf7ef]">作品设定</Text>
            <Input
              class="dark:text-[#faf7ef] h-24 bg-white dark:bg-[#20393a] p-2"
              multiline
              placeholder="人物与大纲"
              testID="workNotes"
              value={b().notes}
              onChange={(e) => p.app.manuscript.setBook("notes", e.value)}
            />
          </View>
        ) : null}
        {!expandedDesk() ? (
          <Text class="line-clamp-1 text-xs text-[#81796d] dark:text-[#d8d6ca] mt-3 mb-3">
            {bookLabel(p.app.session.data(), b())}　 /　 {c().volume}
          </Text>
        ) : null}
        {locked() ? (
          <Text
            testID="workflowDraftLocked"
            class="self-center text-xs mb-2"
            style={{ color: colors(p.app).secondary }}
          >
            自动生文中 · 本章暂时只读
          </Text>
        ) : null}
        {selected() && !bubble() && !p.app.find.jumpTarget() ? (
          <SelectionTools
            app={p.app}
            formatting={p.formatting}
            plainFocused={plainFocused}
            collect={p.ordinary() ? collect : undefined}
            dismiss={dismiss}
          />
        ) : null}
        {!actionLocked() && p.app.suggestion.valid() && !section() ? (
          <Suggestion app={p.app} />
        ) : null}
        {!actionLocked() && copilot.enabled() && !section() ? (
          <View class="flex-row items-center">
            <Text class="flex-1 text-xs text-[#47675f] dark:text-[#bfd6ce]">
              {copilot.ghost()
                ? "Tab 采纳 · Esc 放弃"
                : copilot.message() || "本章行内续写 · 章末停笔触发"}
            </Text>
            <Action label="关闭行内续写" run={copilot.toggle} />
          </View>
        ) : null}
        {c().bookmark >= 0 ? (
          <Action
            label="回到本章标记"
            run={() => {
              const at = Math.min(c().bookmark, c().body.length);
              position.cancel();
              position.mark(at);
              draft?.focus();
              draft?.setSelection(at, at);
            }}
          />
        ) : null}
        <View
          class="flex-1 overflow-hidden"
          ref={(r) => {
            page = r;
          }}
          onLayout={(e) => {
            frame.set({
              top: e.bounds.origin.y,
              width: e.bounds.size.width,
              height: e.bounds.origin.y + e.bounds.size.height,
            });
            const id = ++measureId;
            void page?.measure().then((v) => {
              if (v && mounted && id === measureId) origin.set(v.pagePosition);
            });
            typewriter.viewport.set(e.bounds.size.height);
            copilot.frame.set(e.bounds.size);
          }}
        >
          <Paper app={p.app} bodyTop={bodyTop} draft={() => draft} />
          <View
            class="flex-1"
            testID={!outer() && typewriter.ratio() ? "typewriter" : undefined}
            style={{ maskImage: focusLine.mask() }}
            onLayout={(e) => focusLine.layout(e.bounds.size.width)}
          >
            {outer() ? (
              <Scroll
                class="flex-1"
                testID={
                  typewriter.ratio()
                    ? "typewriter"
                    : syncPreview()
                      ? "previewDraftScroll"
                      : "draftScroll"
                }
                ref={typewriter.attach}
                scrollbar={!centered()}
                onLayout={(e) => sync.viewport(e.bounds.size.height)}
                onScroll={(e) => {
                  navigation.changed(e.offset.y, e.contentSize.height);
                  typewriter.offset(e.offset.y);
                  if (copilot.available() && copilot.focused()) {
                    const pt = caret();
                    copilot.point.set({
                      ...pt,
                      y: pt.y + bodyTop() - e.offset.y,
                    });
                  }
                  position.offset(e.offset.y);
                  sync.changed(e);
                }}
              >
                <View
                  onLayout={(e) => {
                    navigation.content.set(e.bounds.size.height);
                    sync.content(e.bounds.size.height);
                  }}
                  style={{
                    paddingTop: bodyTop(),
                    paddingBottom: footer(),
                    height: Math.max(
                      typewriter.viewport(),
                      bodyTop() + typewriter.height() + footer(),
                    ),
                  }}
                >
                  {field()}
                  <EntityMarks />
                  <PlainSensitiveMarks
                    app={p.app}
                    top={bodyTop}
                    inset={hintInset}
                  />
                </View>
              </Scroll>
            ) : batch() ? (
              <Each of={[batch()!]}>
                {(current) => (
                  <Typeset
                    app={p.app}
                    focusLine={focusLine}
                    position={position}
                    onScroll={(e) => {
                      navigation.changed(e.offset.y, e.contentSize.height);
                      position.offset(e.offset.y);
                      sync.changed(e);
                    }}
                    formatting={p.formatting}
                    inline={{
                      batch: current(),
                      bodyTop,
                      footer,
                      viewport: typewriter.viewport,
                      centered,
                      attach,
                      fallback,
                      focus: () => focus(true),
                      blur,
                      origin,
                      feedback: typing,
                    }}
                  />
                )}
              </Each>
            ) : (
              field()
            )}
          </View>
          <FocusStripe app={p.app} line={focusLine} />
          {centered() &&
          !locked() &&
          !c().body &&
          !batch() &&
          !p.app.closing.composing() &&
          !copilot.ghost() ? (
            <Canvas
              class="absolute right-0"
              testID="emptyDraftHint"
              style={{
                pointerEvents: "none",
                left: hintInset(),
                top: bodyTop() - scroll(),
                height: p.app.desk.lineHeight(),
              }}
              draw={(cx) => {
                const prefs = p.app.desk.prefs();
                cx.fillStyle = colors(p.app).secondary + "80";
                cx.font = "14px sans-serif";
                cx.textBaseline = "middle";
                let x = 0;
                for (const ch of draftHint) {
                  cx.fillText(ch, x, p.app.desk.lineHeight() / 2);
                  x += cx.measureText(ch).width + 0.05 * prefs.fontSize;
                }
              }}
            />
          ) : null}
          <View
            class="absolute left-0 right-0"
            onWheel={navigation.wheel}
            style={{ top: titleTop() - scroll(), height: titleHeight() }}
          >
            <ManuscriptField
              style={{
                opacity: p.app.desk.prefs().focusMode ? 0.35 : 1,
                fontFamily: p.app.fonts.family() || undefined,
                textAlign: centered() ? "center" : "left",
                fontSize: titleSize(),
                fontWeight: p.app.desk.prefs().fontBold ? 700 : 400,
                letterSpacing: centered() ? -0.35 : 0,
                color: p.app.desk.prefs().fontColor || colors(p.app).ink,
                placeholderColor: colors(p.app).secondary + "80",
                height: titleHeight(),
              }}
              allowFontScaling={false}
              testID="chapterTitle"
              placeholder="请输入章节标题"
              value={c().title}
              readonly={titleLocked()}
              onCompositionChange={(e) =>
                p.app.closing.composing.set(e.composing)
              }
              onChange={(e) => {
                p.app.challenge.input();
                setTitle(e.value);
              }}
            />
          </View>
          <TypingEffects feedback={typing} />
          <Pulse app={p.app} />
          {!actionLocked() && copilot.ghost() ? (
            <Ghost
              app={p.app}
              move={(offset) => draft?.setSelection(offset, offset)}
            />
          ) : null}
        </View>
        {review() && !p.app.closing.composing() && !locked() ? (
          <RewriteReview
            app={p.app}
            frame={() => ({ ...frame(), left: origin().x })}
            box={selectionBox}
            move={moveCaret}
          />
        ) : null}
        {selected() &&
        bubble() &&
        !p.app.wordLibrary.visible() &&
        !selection.menuHidden() ? (
          <SelectionMenu
            app={p.app}
            box={selectionBox}
            frame={() => ({ ...frame(), left: origin().x })}
            collect={collect}
            dismiss={dismiss}
            notify={p.formatting.notice.set}
          />
        ) : null}
      </View>
      {section() === "手机预览" && wide() ? (
        <View class="ml-5 w-[456px]">
          <PhonePanel app={p.app} />
        </View>
      ) : null}
      {section() === "模型草稿" && wide() ? (
        <View
          class="ml-5 w-[464px] px-3 py-2 rounded-xl border border-[#988e7e40]"
          style={{ backgroundColor: colors(p.app).surface }}
        >
          <ModelPanel app={p.app} />
        </View>
      ) : null}
      {section() === "参考" && wide() ? (
        <View class="ml-5 w-[410px] rounded-xl border border-[#dfdacf] bg-[#f7f5ef] dark:border-[#355051] dark:bg-[#1b3333] px-4 py-3">
          <Text class="text-base font-bold text-[#372f24] dark:text-[#fffefa] mb-2">
            参考与素材
          </Text>
          <Cards app={p.app} locate={locate} docked />
        </View>
      ) : null}
    </View>
  );
}
