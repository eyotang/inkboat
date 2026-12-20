import { richSpan } from "../core/textBlocks";
import {
  RichEditor,
  createRichEditor,
  StarterKit,
  clearNodes,
  toggleWrap,
  toggleList,
  setTextSelection,
  type RichNodeJSON,
} from "nsh/base";
import { cleanup, signal, Text } from "nsh";
import { View } from "nsh";
import { Button } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { sameJson, chapter, snapshot } from "../core/library";
export function Typeset(p: {
  range: { start: number; end: number; body: string } | null;
  fontSize: number;
  lineHeight: number;
  family: string;
  target: ReturnType<typeof chapter>;
  writeManual: (target: ReturnType<typeof chapter>, value: string) => void;
  save: (change: () => void) => void;
  close: () => void;
}) {
  const target = p.target;
  const doc: RichNodeJSON = {
    type: "doc",
    content: target.body.split("\n").map((text) => ({
      type: "paragraph",
      content: text ? [{ type: "text", text }] : [],
    })),
  };
  const session = createRichEditor({
    extensions: [StarterKit.configure({ trailingNode: false })],
    doc: target.formatted?.body === target.body ? target.formatted.doc : doc,
  });
  // Native text fields count line breaks as one character. The rich editor
  // also counts both sides of each block, including list and quote wrappers.
  const range = p.range;
  if (range && range.body === target.body) {
    const span = richSpan(
      session.getJSON(),
      target.body,
      range.start,
      range.end,
    );
    if (span) session.run(setTextSelection(span.from, span.to));
  }
  let previous = session.getJSON(),
    started = false;
  const revision = signal(0);
  function refresh() {
    revision.set(revision() + 1);
  }
  function active(name: string, level?: number) {
    revision();
    if (
      name === "paragraph" &&
      (session.isActive("blockquote") || session.isActive("listItem"))
    )
      return false;
    return session.isActive(name, level ? { level } : undefined);
  }
  cleanup(() => session.dispose());
  function save() {
    refresh();
    const body = session.textBetween(undefined, undefined, "\n");
    const formatted = { body, doc: session.getJSON() };
    if (sameJson(previous, formatted.doc)) return;
    previous = formatted.doc;
    if (
      sameJson(formatted, target.formatted) ||
      (!body && !target.body && !target.formatted)
    )
      return;
    p.save(() => {
      if (!started && target.body && target.body === body) snapshot(target);
      started = true;
      p.writeManual(target, body);
      target.formatted = formatted;
      target.rich = formatted.doc;
    });
  }
  const commands = [
    ["粗体", "bold"],
    ["斜体", "italic"],
    ["下划线", "underline"],
    ["删除线", "strike"],
    ["一级标题", "heading", 1],
    ["二级标题", "heading", 2],
    ["三级标题", "heading", 3],
    ["正文", "paragraph"],
    ["引用", "blockquote"],
    ["项目符号", "bulletList"],
    ["编号", "orderedList"],
  ] as const;
  function apply(name: string, level?: number) {
    if (name === "paragraph") session.run(clearNodes());
    else if (name === "heading") {
      session.run({
        command: "setBlockType",
        name,
        attrs: level ? { level } : {},
      });
    } else if (name === "blockquote") {
      session.run(toggleWrap(name));
    } else if (name === "bulletList" || name === "orderedList") {
      session.run(toggleList(name, "listItem"));
    } else session.run({ command: "toggleMark", name });
    refresh();
  }
  return (
    <View class="flex-1 gap-3">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 text-sm text-[#736a5d] dark:text-[#c3d2ce] line-clamp-1">
          {target.volume}　/　{target.title}　·　排版
        </Text>
        <Action label="撤销" run={() => session.run({ command: "undo" })} />
        <Action label="重做" run={() => session.run({ command: "redo" })} />
        <Button
          class="rounded-md px-3 py-2 bg-[#24534a] dark:bg-[#386f64]"
          onPress={() => {
            save();
            p.close();
          }}
        >
          <Text class="text-sm text-white">完成排版</Text>
        </Button>
      </View>
      <View class="flex-row flex-wrap items-center gap-1 p-2 rounded-lg bg-[#f1efe7] dark:bg-[#1e3535]">
        {commands.map(([label, name, level]) => (
          <Button
            class={
              active(name, level)
                ? "px-1 py-2 rounded-md bg-[#d9e7de] dark:bg-[#365c53]"
                : "px-1 py-2 rounded-md hover:bg-[#e5e1d8] dark:hover:bg-[#2e4b49]"
            }
            onPress={() => apply(name, level)}
          >
            <Text class="text-sm text-[#334a43] dark:text-[#e3f3ec]">
              {label}
            </Text>
          </Button>
        ))}
      </View>
      <RichEditor
        class="flex-1"
        editor={session}
        onChange={save}
        onSelectionChange={refresh}
        styles={{
          nodes: {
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
            fontSize: p.fontSize,
            lineHeight: p.lineHeight,
            fontFamily: p.family || undefined,
            color: dark() ? "#faf7ef" : "#282621",
          },
        }}
      />
    </View>
  );
}
