import { avoidMatch } from "../core/findPlacement";
import {
  Clipboard,
  effect,
  keymap,
  windowSize,
  type ViewRef,
  signal,
  Text,
  View,
} from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";
import { activeFormat } from "../core/library";

export const marks = [
  ["粗体", "bold"],
  ["斜体", "italic"],
  ["下划线", "underline"],
  ["删除线", "strike"],
] as const;
type Mark = (typeof marks)[number][1] | "clear";
type Span = { start: number; end: number };

// Transfer each request just once and only to the same chapter and selection.
// A late native event or an unrelated visit to 排版 must never style other text.
export function createFormatSelection(app: ApplicationState) {
  const selection = app.assistant.selection;
  const nav = app.navigation;
  type Range = ReturnType<typeof selection.current>;
  let opening: { mark: Mark; range: NonNullable<Range> } | null = null;
  const requested = signal<Range>(null);
  let returning: Range = null;
  type Inline = {
    current: () => boolean;
    apply: (mark: Mark) => void;
    active: (mark: Mark) => boolean;
  };
  const inline = signal<Inline | null>(null);
  return {
    notice: signal(""),
    requested: () => {
      const range = requested();
      return (
        !!range &&
        range.chapter === app.session.c() &&
        (range.start === range.end || range === selection.current())
      );
    },
    attach(editor: Inline) {
      inline.set(editor);
      return () => {
        if (inline() !== editor) return;
        inline.set(null);
        requested.set(null);
      };
    },
    active(mark: Mark) {
      const editor = inline();
      return editor?.current() ? editor.active(mark) : false;
    },
    apply(mark: Mark) {
      if (
        app.closing.composing() ||
        !app.session.ready() ||
        app.workflow.contentLocked()
      )
        return;
      // An untouched Input starts at the end and need not emit a selection
      // event on focus. Only a draft shortcut may enter this path.
      if (!selection.caret()) {
        const end = app.session.c().body.length;
        selection.mark({ start: end, end });
      }
      const range = selection.caret();
      if (!range) return;
      const editor = inline();
      if (editor?.current()) return editor.apply(mark);
      const plain = !activeFormat(range.chapter);
      if (plain && mark === "clear") return;
      const canMount =
        plain && !app.desk.plainDraft() && !app.desk.prefs().typewriter;
      if (range.start === range.end && !canMount) return;
      opening = { mark, range };
      app.copilot.cancel();
      // A plain Input is replaced in place for its first style. Dedicated
      // plain modes keep the original round-trip through the formatting panel.
      if (canMount) {
        requested.set(range);
        return;
      }
      nav.drawer.set(false);
      nav.section.set("");
      nav.typesetting.set(range.chapter);
    },
    takeMark() {
      const request = opening;
      opening = null;
      if (
        !request ||
        selection.caret() !== request.range ||
        app.workflow.contentLocked()
      ) {
        requested.set(null);
        return null;
      }
      // A stored mark has no document changes to keep the rich host alive
      // until the next keystroke. Release it when this host detaches.
      if (request.range.start !== request.range.end) requested.set(null);
      return request.mark;
    },
    finish(range: Span | null) {
      selection.mark(range ?? { start: 0, end: 0 });
      // A collapsed caret also identifies a return from the formatting
      // panel, even though only a real selection is applied to the draft.
      returning = selection.caret();
      nav.typesetting.set(null);
    },
    takeReturn() {
      const range = returning;
      returning = null;
      return range && selection.caret() === range ? range : null;
    },
  };
}

export type Formatting = ReturnType<typeof createFormatSelection>;

export function FormatButton(p: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  run: () => void;
}) {
  return (
    <Button
      class={
        "items-center justify-center h-7 px-1.5 rounded " +
        (p.selected
          ? "bg-[#ac4b3426] dark:bg-[#ffbd9630]"
          : "hover:bg-[#988e7e28]") +
        feedback
      }
      accessibilityLabel={p.label}
      selected={p.selected}
      disabled={p.disabled}
      style={{ opacity: p.disabled ? 0.4 : 1 }}
      onPress={() => {
        if (!p.disabled) p.run();
      }}
    >
      <Text
        class={
          p.selected
            ? "text-[13px] text-[#923819] font-bold dark:text-[#ffd8b6]"
            : "text-[13px] text-[#504538] dark:text-[#f7efdf]"
        }
      >
        {p.label}
      </Text>
    </Button>
  );
}

export function SelectionTools(p: {
  app: ApplicationState;
  formatting: Formatting;
  plainFocused: () => boolean;
  collect?: (tool: "妙笔" | "灵感") => void;
  dismiss: () => void;
}) {
  let toolbar: ViewRef | undefined;
  async function makeRoom() {
    const search = p.app.find;
    if (!search.visible()) return;
    const rect = await toolbar?.measure();
    const popup = search.placement();
    if (
      !rect ||
      !popup ||
      !search.visible() ||
      !p.app.assistant.selection.selected()
    )
      return;
    const next = avoidMatch(
      popup,
      {
        left: rect.pagePosition.x,
        top: rect.pagePosition.y,
        ...rect.bounds.size,
      },
      windowSize(),
    );
    if (next) search.origin.set(next);
  }
  const locked = () => p.app.workflow.contentLocked();
  const copyError = signal(false);
  async function copy() {
    const range = p.app.assistant.selection.current();
    if (!range || !locked()) return;
    try {
      const result = await Clipboard.writeText(
        range.body.slice(range.start, range.end),
      );
      copyError.set(result === "failed");
    } catch {
      copyError.set(true);
    }
  }
  // The plain host can select read-only text but does not dispatch Copy
  // consistently. Preserve the native rich clipboard and all other fields.
  effect(() => {
    if (!locked() || !p.plainFocused()) return;
    return keymap.bind("mod+c", () => void copy(), {
      when: "always",
      overFocused: true,
    });
  });
  return (
    <View
      ref={(v) => (toolbar = v)}
      onLayout={() => void makeRoom()}
      class="flex-row flex-wrap self-center items-center gap-1 mb-2 p-1 rounded-xl border border-[#99856838] bg-[#fffdf8] dark:bg-[#35312a]"
    >
      {locked() ? (
        <FormatButton
          label={copyError() ? "复制失败，重试" : "复制选区"}
          run={() => void copy()}
        />
      ) : null}
      {p.app.desk.prefs().quickPolish ? (
        <FormatButton
          label="润色选区 · 先预览"
          disabled={p.app.workflow.actionLocked()}
          run={() => {
            if (p.app.assistant.selection.selected())
              p.app.cards.shortcut(false);
          }}
        />
      ) : null}
      {marks.map(([label, name]) => (
        <FormatButton
          label={label}
          selected={p.formatting.active(name)}
          disabled={locked()}
          run={() => p.formatting.apply(name)}
        />
      ))}
      <FormatButton
        label="清除格式"
        disabled={locked()}
        run={() => p.formatting.apply("clear")}
      />
      <FormatButton
        label="加入词库"
        run={() => p.app.wordLibrary.addSelection()}
      />
      {p.collect ? (
        <FormatButton label="添加至对话" run={() => p.collect?.("妙笔")} />
      ) : null}
      {p.collect ? (
        <FormatButton label="加入灵感" run={() => p.collect?.("灵感")} />
      ) : null}
      {p.app.wordLibrary.message() ? (
        <Text class="text-xs dark:text-white">
          {p.app.wordLibrary.message()}
        </Text>
      ) : null}
      <FormatButton label="清除选择" run={p.dismiss} />
    </View>
  );
}
