import { independentTag, type Card } from "../core/cards";
import { bookLabel } from "../core/identity";
import { sparkTransfer } from "./sparkTransfer";
import { SparkVerificationError } from "../persistence/sparkMedia";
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
  closing?: () => boolean,
) {
  const { b, edit, ready, data, provenance } = session;
  const draft = signal(""),
    status = signal(""),
    busy = signal(false),
    preview = signal(""),
    answer = signal("");
  // A host without a window queue uses the ordinary message slot. A
  // same-text write must still invalidate the previous writer's right to clear.
  let messageVersion = 0;
  function setMessage(text: string) {
    messageVersion++;
    status.set(text);
  }
  const message = Object.assign(() => status(), {
    set: setMessage,
    update: (change: (text: string) => string) => status.update(text => {
      messageVersion++;
      return change(text);
    }),
  });
  const media = sparkTransfer(disk, session, setMessage, closing, text => {
    const owner = messageVersion + 1;
    setMessage(text);
    return () => { if (messageVersion === owner) setMessage(""); };
  });
  session.bindBookGuard?.(media.allowBookChange);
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
  function reset(parked = false) {
    media.reset(parked);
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
    // Keep a stopped take attached to its original book object, even when a
    // direct navigation bypasses the panel's beforeLeave guard.
    const file = media.pending(), id = previous?.localBookId;
    const parked = previous && data().books.includes(previous) && media.recording.park(
      () => ready() && data().books.includes(previous) && previous.localBookId === id &&
        (b() === previous ? media.pending() : drafts.get(previous)?.file) === file,
      bytes => {
        const take = { type: "语音" as const, bytes, recorded: true };
        if (b() === previous) media.restore(take);
        else {
          const row = drafts.get(previous);
          drafts.set(previous, { text: row?.text ?? "", tag: row?.tag ?? "", file: take });
        }
      },
    );
    reset(parked);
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
  // Edits can return to the same text while an earlier write is pending.
  let version = 0;
  effect(() => {
    draft();
    media.pending();
    media.draftTag();
    version++;
  });
  const unconfirmed = new Map<Card, {
    book: ReturnType<typeof b>;
    file: ReturnType<typeof media.pending>;
    original: string;
    tag: string;
  }>();
  let latest = 0;
  let retry: (() => Promise<void>) | undefined;
  // Global retry and unrelated edits can commit the same in-memory card.
  effect(() => {
    if (session.status() === "已保存" && !media.working() && unconfirmed.size)
      untracked(() => retry?.());
  });
  const writes = new Set<Promise<void>>();
  function save() {
    const task = submit();
    writes.add(task);
    return task.finally(() => writes.delete(task));
  }
  async function submit() {
    if (media.working() || owner !== b() || !ready()) return;
    const original = draft(),
      current = media.guard(),
      file = media.pending();
    const content = original.trim() || (file ? file.type + "灵感" : "");
    if (!content) return;
    const tag = media.draftTag();
    const value = tag ? content : parseNote(content).value;
    const note = newInspiration(value, tag);
    const started = version;
    const sameDraft = () =>
      current() && started === version && original === draft() &&
      file === media.pending() && tag === media.draftTag();
    message.set("");
    media.working.set(true);
    let submitted = false;
    try {
      const sparkMedia = file ? await media.persist() : undefined;
      if (!sameDraft()) return;
      const list = b().cards;
      const matches = (c: Card) =>
        !c.removed && c.kind === "灵感" && c.content === value &&
        independentTag(c) === independentTag(note) &&
        c.sparkMedia?.id === sparkMedia?.id;
      const existing = list.find(matches);
      if (existing && !unconfirmed.has(existing)) {
        message.set("已存在相同灵感，未重复保存");
        return;
      }
      const card = existing ?? { ...note, sparkMedia };
      unconfirmed.set(card, { book: b(), file, original, tag });
      submitted = true;
      retry = undefined;
      edit(() => { if (!existing) list.push(card); });
      const revision = session.repo.current();
      latest = revision;
      async function confirm(retried = false) {
        const result = await session.repo.drain();
        if (latest !== revision || result.revision < revision ||
            result.revision !== session.repo.current() || (retried && media.working())) return;
        const saved = result.primary === "saved" && result.copy === "saved";
        if (saved) {
          unconfirmed.clear();
          media.confirm();
          latest = 0;
          retry = undefined;
        } else {
          retry = () => confirm(true);
        }
        if (!sameDraft() || !b().cards.includes(card) || !matches(card)) return;
        if (!saved) {
          message.set(result.primary === "saved"
            ? "主库已写入，副本写入失败。草稿已保留，请重试保存"
            : "书库保存失败，草稿已保留，请重试保存");
          return;
        }
        reset();
        message.set("灵感已保存");
      }
      await confirm();
    } catch (error) {
      if (sameDraft()) message.set(submitted
        ? "书库保存失败，草稿已保留，请重试保存"
        : error instanceof SparkVerificationError
          ? "附件回读校验失败，草稿已保留，请重试"
          : "附件未能保存，草稿已保留，请重试");
    } finally {
      if (current()) media.working.set(false);
    }
  }
  // A repository receipt covers cards, never the independent input buffer.
  // Review one book at a time, also when the input page is no longer mounted.
  function exitDraft() {
    const active = b(), started = version;
    const text = draft(), file = media.pending(), tag = media.draftTag();
    const parked = data().books.filter(book => book !== active && drafts.has(book));
    const visible = !!(text || file || tag);
    const target = visible ? active : parked.shift();
    const note = visible ? { text, file, tag } : target && drafts.get(target);
    const contents = [
      note?.text && "正文",
      note?.file?.recorded ? "录音" : note?.file?.type,
      note?.tag && "标签",
    ].filter(Boolean).join("、");
    const current = () =>
      active === b() && text === draft() && file === media.pending() &&
      tag === media.draftTag() && started === version && !media.working() &&
      (!target || data().books.includes(target));
    return {
      label: target ? bookLabel(data(), target) : "",
      contents,
      current,
      more: parked.length > 0,
      discard() {
        if (!target || !current()) return;
        if (target === active) reset();
        else drafts.delete(target);
      },
    };
  }
  async function drain() {
    while (writes.size) await Promise.all(writes);
    // A global retry can finish before the delayed status indicator changes.
    // Reconcile the existing receipt without initiating a write.
    await retry?.();
  }
  // Only an explicit close despite a failed primary abandons retryable cards.
  // Never enumerate attachments or infer ownership from a filename.
  async function abandon(leaving: () => boolean) {
    const receipt = await session.repo.drain();
    if (receipt.primary !== "failed") return;
    for (const [card, attempt] of unconfirmed) {
      const ref = card.sparkMedia;
      if (!ref || !attempt.file || disk.fingerprintBytes(attempt.file.bytes) !== ref.id) continue;
      const exclusive = () => {
        if (!leaving() || writes.size || session.repo.current() !== receipt.revision ||
            !data().books.includes(attempt.book) || !attempt.book.cards.includes(card) ||
            card.removed || card.sparkMedia !== ref) return false;
        const uses = (row: Card) => row.sparkMedia?.id === ref.id;
        if (data().inspirations.some(uses)) return false;
        for (const book of data().books) {
          if (book.cards.some(row => row !== card && uses(row))) return false;
          const parked = drafts.get(book);
          const file = book === b() ? media.pending() : parked?.file;
          if (file && disk.fingerprintBytes(file.bytes) === ref.id &&
              (book !== attempt.book || file !== attempt.file ||
               (book === b() ? draft() : parked?.text) !== attempt.original ||
               (book === b() ? media.draftTag() : parked?.tag) !== attempt.tag)) return false;
        }
        return true;
      };
      if (exclusive()) await session.repo.discardUnreferenced(ref.id,
        () => media.discard(ref, exclusive));
    }
  }
  return {
    draft,
    abandon,
    exitDraft,
    drain,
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
