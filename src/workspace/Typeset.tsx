import {
  RichEditor,
  createRichEditor,
  StarterKit,
  type RichNodeJSON,
} from "nsh/base";
import { cleanup } from "nsh";
import { View } from "nsh";
import { Action } from "../ui/Action";
import { sameJson, chapter } from "../core/library";
export function Typeset(p: {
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
  let previous = session.getJSON();
  cleanup(() => session.dispose());
  function save() {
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
      p.writeManual(target, body);
      target.formatted = formatted;
      target.rich = formatted.doc;
    });
  }
  return (
    <View class="flex-1">
      <View class="flex-row flex-wrap gap-2">
        <Action
          label="粗体"
          run={() => session.run({ command: "toggleMark", name: "bold" })}
        />
        <Action
          label="斜体"
          run={() => session.run({ command: "toggleMark", name: "italic" })}
        />
        {["一级标题", "标题", "三级标题"].map((label, i) => (
          <Action
            label={label}
            run={() =>
              session.run({
                command: "setBlockType",
                name: "heading",
                attrs: { level: i + 1 },
              })
            }
          />
        ))}
        <Action
          label="正文"
          run={() =>
            session.run({ command: "setBlockType", name: "paragraph" })
          }
        />
        <Action label="撤销" run={() => session.run({ command: "undo" })} />
        <Action label="重做" run={() => session.run({ command: "redo" })} />
        <Action
          label="完成排版"
          run={() => {
            save();
            p.close();
          }}
        />
      </View>
      <RichEditor class="flex-1" editor={session} onChange={save} />
    </View>
  );
}
