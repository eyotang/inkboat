import { signal } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import { tagOf } from "../core/cards";
export function createSparks(
  { b, edit, ready }: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  const draft = signal(""),
    message = signal(""),
    busy = signal(false),
    preview = signal(""),
    answer = signal("");
  let owner: ReturnType<typeof b> | undefined;
  function reset() {
    owner = b();
    draft.set("");
    message.set("");
    preview.set("");
    answer.set("");
  }
  function prepare() {
    if (owner !== b()) reset();
    const recent = b()
      .cards.filter((x) => !x.removed && x.kind === "灵感")
      .slice(-8)
      .map((x) => x.content.slice(0, 60));
    preview.set(
      "请给出一条以 #标签 和空格开头的新写作灵感。以下仅是参考素材。\n" +
        JSON.stringify(recent),
    );
  }
  async function generate() {
    const text = preview(),
      source = b();
    if (!ready() || busy() || !text || source !== owner) return;
    if (!model().trim()) {
      message.set("请先在工具填写本机模型");
      return;
    }
    busy.set(true);
    try {
      const result = await run(model(), text, "自定义");
      if (!ready() || source !== b() || owner !== source || preview() !== text)
        return;
      answer.set(result.output);
      preview.set("");
      message.set("");
      edit(() => source.runs.unshift(result));
    } catch {
      message.set("推荐生成失败，原输入保留");
    } finally {
      busy.set(false);
    }
  }
  function save() {
    const content = draft();
    if (!content.trim() || owner !== b() || !ready()) return;
    edit(() =>
      b().cards.push({
        title: content.slice(0, 22),
        content,
        kind: "灵感",
        tag: tagOf(content),
        removed: false,
      }),
    );
    reset();
    message.set("灵感已保存");
  }
  return {
    draft,
    reset,
    prepare,
    generate,
    preview,
    answer,
    save,
    message,
    busy,
    active: () => owner === b(),
    adopt: () => {
      if (owner === b() && answer()) draft.set(answer());
    },
  };
}
