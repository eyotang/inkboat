import { independentTag } from "../core/cards";
import { sparkTransfer } from "./sparkTransfer";
import type { Desktop } from "../persistence/ports";
import { newInspiration, parseNote } from "../core/inspiration";
import { signal, effect, untracked } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import { resolvePrompt, promptMessages } from "../core/prompts/resolve";
export function createSparks(
  session: Session,
  disk: Desktop,
  run: Services["runLocal"],
  model: () => string,
) {
  const { b, edit, ready, data, provenance } = session;
  const draft = signal(""),
    message = signal(""),
    busy = signal(false),
    preview = signal(""),
    answer = signal("");
  const media = sparkTransfer(disk, session, message.set);
  let owner: ReturnType<typeof b> | undefined;
  // Unsaved notes are private. Use book objects, since restored libraries
  // can reuse the same numeric IDs. Keep bytes only in memory until save.
  const drafts = new WeakMap<
    ReturnType<typeof b>,
    { text: string; tag: string; file: ReturnType<typeof media.pending> }
  >();
  const privateLists = new WeakSet<ReturnType<typeof b>>();
  function rememberList(showLibrary: boolean) {
    if (showLibrary) privateLists.delete(b());
    else privateLists.add(b());
  }
  let previewBook = 0;
  function reset() {
    media.reset();
    previewBook = 0;
    owner = b();
    draft.set("");
    message.set("");
    preview.set("");
    answer.set("");
  }
  function followBook() {
    const previous = owner;
    if (previous && (draft() || media.pending() || media.draftTag()))
      drafts.set(previous, {
        text: draft(),
        tag: media.draftTag(),
        file: media.pending(),
      });
    reset();
    const saved = drafts.get(b());
    if (saved) {
      drafts.delete(b());
      draft.set(saved.text);
      media.draftTag.set(saved.tag);
      if (saved.file) media.restore(saved.file);
    }
  }
  effect(() => {
    if (owner !== b()) untracked(followBook);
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
  async function save() {
    if (media.working() || owner !== b() || !ready()) return;
    const original = draft(),
      current = media.guard(),
      file = media.pending();
    const content = original.trim() || (file ? file.type + "灵感" : "");
    if (!content) return;
    const tag = media.draftTag();
    const value = tag ? content : parseNote(content).value;
    const note = newInspiration(value, tag);
    media.working.set(true);
    try {
      const sparkMedia = file ? await media.persist() : undefined;
      if (
        !current() ||
        original !== draft() ||
        file !== media.pending() ||
        tag !== media.draftTag()
      )
        return;
      const list = b().cards;
      if (
        list.some(
          (c) =>
            !c.removed &&
            c.kind === "灵感" &&
            c.content === value &&
            independentTag(c) === independentTag(note) &&
            c.sparkMedia?.id === sparkMedia?.id,
        )
      ) {
        message.set("已存在相同灵感，未重复保存");
        return;
      }
      edit(() => list.push({ ...note, sparkMedia }));
      reset();
      message.set("灵感已保存");
    } catch {
      if (current()) message.set("附件未能保存，草稿已保留，请重试");
    } finally {
      if (current()) media.working.set(false);
    }
  }
  return {
    draft,
    media,
    rememberList,
    showLibrary: () => !privateLists.has(b()),
    prepare,
    generate,
    preview,
    answer,
    save,
    message,
    busy,
    active: () => owner === b(),
    adopt: () => {
      if (owner === b() && answer()) {
        media.draftTag.set("");
        draft.set(answer());
      }
    },
  };
}
