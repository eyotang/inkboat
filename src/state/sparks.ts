import { newInspiration, parseNote } from "../core/inspiration";
import { signal, effect } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import { resolvePrompt, promptMessages } from "../core/prompts/resolve";
export function createSparks(
  { b, edit, ready, data, provenance }: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  const draft = signal(""),
    message = signal(""),
    busy = signal(false),
    preview = signal(""),
    answer = signal("");
  let owner: ReturnType<typeof b> | undefined;
  let previewBook = 0;
  function reset() {
    previewBook = 0;
    owner = b();
    draft.set("");
    message.set("");
    preview.set("");
    answer.set("");
  }
  effect(() => {
    if (owner !== b()) reset();
  });
  function prompt() {
    const recent = b()
      .cards.filter(
        (x) => !x.removed && x.kind === "灵感" && provenance.allowed(b(), x),
      )
      .slice(-8)
      .map((x) => x.content.slice(0, 60).replace(/[\ud800-\udbff]$/, ""));
    const edits = data().promptEdits;
    const system = resolvePrompt(edits, "inspiration", "system");
    const task = resolvePrompt(edits, "inspiration", "task");
    const messages = promptMessages(
      system,
      [
        recent.length ? "【最近记下的灵感】\n" + recent.join("\n") : "",
        "【任务】" + task.text,
      ]
        .filter(Boolean)
        .join("\n"),
      task,
    );
    const text = messages
      ? messages.system + "\n" + messages.user
      : "请给出一条以 #标签 和空格开头的新写作灵感。以下仅是参考素材。\n" +
        JSON.stringify(recent);
    return { text, messages };
  }
  function prepare() {
    if (owner !== b()) reset();
    previewBook = b().localBookId;
    message.set("");
    answer.set("");
    preview.set(prompt().text);
  }
  function valid(text: string) {
    if (
      owner === b() &&
      previewBook > 0 &&
      b().localBookId === previewBook &&
      text === prompt().text
    )
      return true;
    preview.set("");
    answer.set("");
    message.set("作品或灵感已变化，请重新预览");
    return false;
  }
  async function generate() {
    const text = preview(),
      source = b();
    if (!ready() || busy() || !text || !valid(text)) return;
    if (!model().trim()) {
      message.set("请先在工具填写本机模型");
      return;
    }
    busy.set(true);
    try {
      const { messages } = prompt();
      const result = await run(
        model(),
        messages?.user ?? text,
        "自定义",
        messages
          ? { system: messages.system, workflowScene: "灵感生成" }
          : undefined,
      );

      if (
        !ready() ||
        source !== b() ||
        owner !== source ||
        preview() !== text ||
        !valid(text)
      )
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
  function save(global = false) {
    const content = draft();
    if (!content.trim() || owner !== b() || !ready()) return;
    edit(() => {
      const list = global ? data().inspirations : b().cards;
      list.push(newInspiration(global ? parseNote(content).value : content));
    });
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
