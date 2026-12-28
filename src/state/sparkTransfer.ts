import { signal } from "nsh";
import { diagnoseVoice, monitorVoice } from "../core/sparkAudio";
import { sparkDrop, dropTip, type SparkDrop } from "../core/sparkDrop";
import { bookLabel } from "../core/identity";
import { newInspiration } from "../core/inspiration";
import {
  mediaLimit,
  mediaURL,
  notePacket,
  packetLimit,
  readPacket,
  voice,
  type SparkMedia,
} from "../core/sparkMedia";
import { pocketNote } from "../core/pocketNote";
import { sparkStore } from "../persistence/sparkMedia";
import type { Desktop } from "../persistence/ports";
import { independentTag, type Card } from "../core/cards";
import type { Session } from "./session";

export function sparkTransfer(
  disk: Desktop,
  session: Session,
  message: (s: string) => void,
) {
  const store = sparkStore(disk);
  const pending = signal<
    { type: SparkMedia["type"]; bytes: Uint8Array } | undefined
  >(undefined);
  const draftTag = signal("");
  const preview = signal(""),
    working = signal(false),
    playing = signal(false);
  const target = signal<Card | SparkMedia | "draft" | null>(null);
  const started = signal(false);
  const playingFor = (card?: Card) =>
    playing() && target() === (card ?? "draft");
  function detach(card: Card) {
    if (target() === card) stop();
  }
  const generation = signal(0);
  let playId = 0,
    playback: ReturnType<typeof monitorVoice> | undefined;
  function stop() {
    playId++;
    playback?.stop();
    playback = undefined;
    playing.set(false);
    target.set(null);
    started.set(false);
  }
  function invalidate() {
    generation.update((n) => n + 1);
    stop();
    working.set(false);
  }
  function removeAttachment() {
    invalidate();
    pending.set(undefined);
    preview.set("");
  }
  function reset() {
    removeAttachment();
    draftTag.set("");
  }
  function restore(file: NonNullable<ReturnType<typeof pending>>) {
    stop();
    preview.set(mediaURL(file.type, file.bytes));
    pending.set(file);
  }
  function guard() {
    const book = session.b(), id = book.localBookId,
      rev = generation();
    return () =>
      book === session.b() && book.localBookId === id && rev === generation() && session.ready();
  }
  type Draft = ReturnType<typeof signal<string>>;
  async function drop(event: SparkDrop, draft: Draft) {
    try {
      const { kind, path } = sparkDrop(event);
      await pick(kind, draft, path);
    } catch {
      stop();
      message(dropTip);
    }
  }
  async function pick(
    kind: SparkMedia["type"] | "灵感包",
    draft: Draft,
    path?: string,
  ) {
    if (working()) return;
    stop();
    const current = guard();
    const packet = kind === "灵感包";
    const limit = packet ? packetLimit : mediaLimit;
    if (packet && (draft() || pending() || draftTag()))
      return message("请先保存当前草稿，或清空后导入");
    working.set(true);
    message("");
    try {
      let bytes: Uint8Array;
      const limitTip = packet ? "灵感包限 6 MiB" : "附件限 4 MiB";
      if (path) {
        const size = await disk.droppedSize(path);
        if (!current()) return;
        if (size > limit) return message(limitTip);
        bytes = await disk.readBytes(path);
      } else {
        const item = await disk.pick(limit);
        if (!item || !current()) return;
        if (!item.file || (item.file.size ?? 0) > limit)
          return message(limitTip);
        bytes = new Uint8Array(await item.file.arrayBuffer());
      }
      if (!current()) return;
      if (bytes.length > limit) return message(limitTip);
      const row = packet
        ? readPacket(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
        : null;
      const media = row
        ? row.media
        : { type: kind as SparkMedia["type"], bytes };
      const url = media ? mediaURL(media.type, media.bytes) : "";
      if (!current() || (packet && (draft() || pending() || draftTag()))) return;
      stop();
      pending.set(media);
      preview.set(url);
      if (row) {
        draftTag.set(row.tag);
        draft.set(row.content);
        message("已载入草稿，请核对内容和归属后保存");
      }
    } catch {
      if (current())
        message(
          path
            ? "拖入失败，请改用文件选择按钮，原草稿已保留"
            : packet
              ? "灵感包损坏或不兼容，原稿保留"
              : kind === "语音"
                ? "请选 PCM WAV 或 MP3，原稿保留"
                : "请选 PNG、JPEG 或 WebP，原稿保留",
        );
    } finally {
      if (current()) working.set(false);
    }
  }
  async function play(m?: SparkMedia, card?: Card) {
    const next = card ?? m ?? "draft";
    if (playing() && target() === next) return stop();
    if (working()) return;
    stop();
    const current = guard(),
      id = ++playId;
    const live = () => current() && id === playId;
    target.set(next);
    playing.set(true);
    message("");
    try {
      const bytes = m ? await store.read(m) : pending()?.bytes;
      if (!live() || !bytes) return;
      const audio = voice(bytes);
      // The native player decides whether a clip plays. Inspection is
      // diagnostic only and cannot veto a custom decoder.
      playback = monitorVoice(
        (progress) => disk.playSpeech!(audio, 1, 1, progress),
        () => {
          if (live()) started.set(true);
        },
      );
      const result = await playback.done;
      if (!live() || result === "end" || result === "cancelled") return;
      playback = undefined;
      playing.set(false);
      const reason = disk.voiceCheck
        ? await diagnoseVoice(() => disk.voiceCheck!(audio.format))
        : "";
      if (!live()) return;
      const problem =
        result === "startup"
          ? "语音启动超时，未收到播放进度。"
          : result === "stalled"
            ? "语音播放中断，进度已停止。"
            : "语音播放失败。";
      message(problem + (reason || "请检查音频设备或重新导入。"));
    } catch {
      if (live()) message("无法读取语音，请重新导入");
    } finally {
      if (live()) stop();
    }
  }
  async function persist() {
    const m = pending();
    return m && store.put(m.type, m.bytes);
  }
  async function image(m: SparkMedia) {
    return mediaURL("图片", await store.read(m));
  }
  // The UI must confirm exactly the revision it previewed. Never rebind
  // an old confirmation to a new book or a replacement advanced by a picker.
  function review(card: Card) {
    const current = guard(),
      before = card.content,
      title = card.title,
      rawTag = card.tag,
      independent = card.sparkTagIndependent,
      tag = independentTag(card),
      media = card.sparkMedia,
      stamp = card.sparkUpdated;
    const local = session.b().cards.includes(card);
    let used = false,
      cancelled = false;
    function active() {
      return (
        !cancelled &&
        current() &&
        !session.failed() &&
        !card.removed &&
        card.kind === "灵感" &&
        card.content === before &&
        independentTag(card) === tag &&
        card.sparkMedia === media &&
        card.sparkUpdated === stamp &&
        (local ? session.b().cards : session.data().inspirations).includes(card)
      );
    }
    const valid = () => !used && active();
    async function confirm(mode: "library" | "file") {
      if (working() || !valid() || (mode === "library" && !local)) return false;
      used = true;
      working.set(true);
      try {
        const bytes = media ? await store.read(media) : undefined;
        if (!active()) return false;
        if (mode === "library") {
          if (card.title !== title || card.tag !== rawTag ||
              card.sparkTagIndependent !== independent) return false;
          const rows = session.data().inspirations;
          if (
            rows.some(
              (row) =>
                row.sparkShared === true && !row.removed &&
                row.content === before &&
                independentTag(row) === tag &&
                row.sparkMedia?.id === media?.id,
            )
          ) {
            message("全库已有相同灵感");
            return false;
          }
          const link = crypto.randomUUID();
          session.edit(() => {
            card.sparkLink = link;
            rows.push({
              ...newInspiration(before, tag),
              title,
              tag: rawTag,
              sparkTagIndependent: independent,
              sparkShared: true,
              sparkLink: link,
              sparkSourceBook: session.b().localBookId,
              sparkMedia: media ? { ...media } : undefined,
            });
          });
          message("已共享一份到全库，本书原件保留");
        } else {
          const url = media && bytes ? mediaURL(media.type, bytes) : "";
          await store.exportFile(notePacket(before, url, tag), "inknote");
          if (current()) message("已导出单条灵感包");
        }
        return true;
      } catch {
        if (current())
          message("分享未完成，请检查附件、内容长度和文件夹权限后重试");
        return false;
      } finally {
        if (current()) working.set(false);
      }
    }
    return {
      valid,
      confirm,
      card,
      local,
      before,
      title,
      tag,
      media,
      cancel: () => {
        cancelled = true;
      },
    };
  }
  function original(copy: Card) {
    if (!copy.sparkShared || typeof copy.sparkLink !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(copy.sparkLink) ||
        !Number.isSafeInteger(copy.sparkSourceBook) || copy.removed) return;
    const data = session.data();
    const owners = data.books.filter(b => b.localBookId === copy.sparkSourceBook);
    if (owners.length !== 1) return;
    const matches = owners[0].cards.filter(c => c.sparkLink === copy.sparkLink);
    const c = matches[0];
    if (matches.length !== 1 || c.kind !== "灵感" || c.removed || c.sparkShared ||
        c.content !== copy.content || c.title !== copy.title || c.tag !== copy.tag ||
        !!c.sparkTagIndependent !== !!copy.sparkTagIndependent ||
        // Book pinning stays local. A pinned library copy has its own change.
        copy.pinned || c.sparkMedia?.id !== copy.sparkMedia?.id ||
        c.sparkMedia?.type !== copy.sparkMedia?.type) return;
    return c;
  }
  function reclaim(card: Card) {
    const current = guard(),
      owner = session.b();
    const target = bookLabel(session.data(), owner);
    const revoke = card.sparkShared === true;
    const source = original(card);
    const sourceOwner = source && session.data().books.find(b => b.cards.includes(source));
    const sourceLabel = sourceOwner ? bookLabel(session.data(), sourceOwner) : "";
    const choices = session.data().books.filter(b => !b.studySource).map(book => ({
      book, id: book.localBookId, label: bookLabel(session.data(), book),
    }));
    const selected = signal<typeof choices[number] | null>(null);
    const destination = () => {
      const choice = selected();
      if (!choice || !choices.includes(choice)) return;
      const data = session.data();
      if (data.books.includes(choice.book) && !choice.book.studySource &&
          choice.book.localBookId === choice.id &&
          choice.label === bookLabel(data, choice.book)) return choice;
    };
    const before = JSON.stringify(card);
    let closed = false;
    function valid() {
      return (
        !closed &&
        current() &&
        !session.failed() &&
        !session.loading() &&
        !session.conflict() &&
        target === bookLabel(session.data(), owner) &&
        card.kind === "灵感" &&
        !card.sparkWithdrawn &&
        (!source || (!!sourceOwner && session.data().books.includes(sourceOwner) &&
          sourceOwner.cards.includes(source) && bookLabel(session.data(), sourceOwner) === sourceLabel &&
          original(card) === source)) &&
        session.data().inspirations.includes(card) &&
        before === JSON.stringify(card)
      );
    }
    async function confirm() {
      const keep = revoke && !source ? destination() : undefined;
      if (!valid() || working() || (revoke && !source && !keep)) return false;
      closed = true;
      stop();
      session.edit(() => {
        const shared = session.data().inspirations;
        const i = shared.indexOf(card);
        // A confirmed share was a copy. Only remove that exact library
        // object; neither title nor content identifies its private original.
        if (revoke && source) {
          shared.splice(i, 1);
          return;
        }
        // Never carry an archive binding or stale references into a work.
        const {
          title,
          content,
          tag,
          pinned,
          removed,
          sparkUpdated,
          sparkMedia,
        } = card;
        (keep?.book ?? owner).cards.push({
          kind: "灵感",
          title,
          content,
          tag,
          ...(card.sparkTagIndependent ? { sparkTagIndependent: true } : {}),
          pinned,
          removed,
          sparkUpdated,
          sparkMedia: sparkMedia && { ...sparkMedia },
        });
        // Archive export needs the source key to remove this row from its original settings.
        if (card.sparkOrigin)
          shared[i] = {
            kind: "灵感",
            title: "",
            content: "",
            removed: true,
            sparkWithdrawn: true,
            sparkOrigin: { ...card.sparkOrigin },
          };
        else shared.splice(i, 1);
      });
      const revision = session.repo.current();
      let saved = false;
      try {
        const state = await session.repo.drain();
        saved =
          state.primary === "saved" &&
          state.copy === "saved" && state.revision === session.repo.current() &&
          !session.failed();
      } catch {
        /* Keep the private revision for the standard save retry. */
      }
      if (current() && revision === session.repo.current())
        message(
          revoke
            ? saved ? (keep ? "已保留为私有并撤销共享 · " + keep.label : "已撤销共享，未更改任何作品") : "撤销共享尚未完整保存，请重试保存，勿退出"
            : saved
            ? "已收回本书，全库不再显示这条灵感"
            : "收回尚未完整保存，请重试保存，勿退出",
        );
      return saved;
    }
    return {
      valid,
      confirm,
      card,
      revoke,
      needsTarget: revoke && !source,
      sourceLabel,
      choices,
      destination,
      select: (choice: typeof choices[number]) => {
        if (valid() && choices.includes(choice)) selected.set(choice);
      },
      target,
      cancel: () => {
        closed = true;
      },
    };
  }
  async function pocket() {
    if (working()) return;
    const current = guard();
    working.set(true);
    try {
      await store.exportFile(pocketNote, "html");
      if (current()) message("已导出离线采集页，请传至手机用浏览器打开");
    } catch {
      if (current()) message("导出失败，请检查文件夹权限后重试");
    } finally {
      if (current()) working.set(false);
    }
  }
  return {
    working,
    guard,
    pending,
    preview,
    draftTag,
    removeAttachment,
    reset,
    invalidate,
    restore,
    pick,
    drop,
    play,
    stop,
    playing,
    playingFor,
    detach,
    started,
    image,
    review,
    reclaim,
    pocket,
    persist,
  };
}
