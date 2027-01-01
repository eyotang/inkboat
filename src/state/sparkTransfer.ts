import { signal } from "nsh";
import { sparkRecording } from "./sparkRecording";
import { awaitOutput, diagnoseVoice, monitorVoice, playbackIssue, playPcm, outputReviews, type OutputReview, type VoicePlayer } from "../core/sparkAudio";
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
  closing: () => boolean = () => false,
  localWarning?: (text: string) => () => void,
) {
  const store = sparkStore(disk);
  const pending = signal<
    { type: SparkMedia["type"]; bytes: Uint8Array; recorded?: boolean } | undefined
  >(undefined);
  const draftTag = signal("");
  const preview = signal(""),
    working = signal(false),
    playing = signal(false);
  const target = signal<Card | SparkMedia | "draft" | null>(null);
  const started = signal(false), silentRoute = signal(false);
  const playingFor = (card?: Card) =>
    playing() && target() === (card ?? "draft");
  function detach(card: Card) {
    if (target() === card) stop();
  }
  const generation = signal(0);
  let playId = 0,
    playback: ReturnType<typeof monitorVoice> | undefined;
  // Shared by PCM and the memory-backed media player. A failed release
  // remains latched. Only the latest request may continue after this barrier.
  let release: Promise<string> | undefined;
  let waitingForMic = false;
  let ownerCheck: ReturnType<typeof setTimeout> | undefined;
  let stopping = false, lockedOutput = "";
  const stoppingText = "正在停止语音，请稍后再切换作品";
  let dismissWarning: (() => void) | undefined;
  function warn(text: string) {
    if (!disk.audioWarning) {
      if (localWarning) dismissWarning = localWarning(text);
      else message(text);
      return;
    }
    // The window forwards toast.show. A void-only host cannot prove
    // ownership, so never send a blanket clear to the shared channel.
    const handle: unknown = disk.audioWarning(text);
    dismissWarning = handle && typeof handle === "object" && "dismissIfCurrent" in handle &&
      typeof handle.dismissIfCurrent === "function" ? handle.dismissIfCurrent as () => void : undefined;
  }
  function clearWarning() {
    const dismiss = dismissWarning;
    dismissWarning = undefined;
    dismiss?.();
  }
  function allowBookChange() {
    if (!release) return true;
    const alreadyStopping = stopping;
    stop();
    if (!disk.audioWarning || alreadyStopping || !stopping) warn(lockedOutput || stoppingText);
    return false;
  }
  function stop() {
    playId++;
    waitingForMic = false;
    clearTimeout(ownerCheck);
    if (playback && release && !stopping && !lockedOutput) {
      stopping = true;
      if (disk.audioWarning) warn(stoppingText);
    }
    playback?.stop();
    playback = undefined;
    playing.set(false);
    target.set(null);
    started.set(false);
    silentRoute.set(false);
  }
  function invalidate() {
    if (recording.processing()) return;
    generation.update((n) => n + 1);
    recording.cancel();
    stop();
    if (recording.phase() !== "releasing") working.set(false);
  }
  function removeAttachment() {
    if (recording.processing()) return;
    invalidate();
    pending.set(undefined);
    preview.set("");
  }
  function reset(parked = false) {
    if (parked) {
      generation.update((n) => n + 1);
      stop();
      pending.set(undefined);
      preview.set("");
    } else {
      recording.cancel();
      removeAttachment();
    }
    draftTag.set("");
  }
  function restore(file: NonNullable<ReturnType<typeof pending>>) {
    stop();
    // The player consumes PCM bytes directly. Avoid retaining a second,
    // base64-encoded copy of each recording in the draft.
    if (file.type === "语音") {
      voice(file.bytes);
      preview.set("");
    } else preview.set(mediaURL(file.type, file.bytes));
    pending.set(file);
  }
  function guard() {
    const book = session.b(), id = book.localBookId,
      rev = generation();
    return () =>
      book === session.b() && book.localBookId === id && rev === generation() && session.ready();
  }
  const recording = sparkRecording(
    disk.microphone,
    working,
    () => {
      const file = pending();
      const current = guard();
      if (file && !file.recorded) return () => false;
      stop();
      return () => current() && file === pending();
    },
    bytes => restore({ type: "语音", bytes, recorded: true }),
    message,
  );
  async function begin() {
    if (closing() || working()) return;
    if (release) {
      stop();
      const id = playId, current = guard(), file = pending();
      waitingForMic = true;
      const problem = await release;
      if (!waitingForMic || id !== playId) return;
      waitingForMic = false;
      if (!current() || file !== pending() || closing()) return;
      if (problem) return warn(problem);
    }
    if (!closing() && !working()) recording.begin();
  }
  function prepareExit() {
    stop();
    const input = recording.prepareExit();
    if (!release) return input;
    const review = outputReviews.get(session.repo);
    return Promise.all([input, release]).then(([mic, output]) => {
      if (review) review.exitFromOutput = !mic && !!output;
      return mic || output;
    });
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
    if (working() || closing()) return;
    stop();
    const current = guard(),
      id = ++playId;
    const live = () => current() && id === playId;
    target.set(next);
    playing.set(true);
    message("");
    try {
      const previous = release && await release;
      if (!live() || working() || closing()) return;
      if (previous) return warn(previous);
      if ((m ?? pending())?.type !== "语音") return;
      const bytes = m ? await store.read(m) : pending()?.bytes;
      if (!live() || !bytes || working() || closing()) return;
      const audio = voice(bytes);
      const output = disk.sparkOutput;
      const direct = audio.pcm16k && output;
      let player: VoicePlayer | undefined;
      // Check for invalidation even when no book command ran (for example,
      // an in-place ID change). The worker can signal a fault before NULL.
      function checkOwner() {
        if (id !== playId) return;
        if (!current()) return stop();
        const issue = playbackIssue(player);
        if (issue?.interrupted) {
          // A bus error can precede a stuck NULL call. Arm the normal stop
          // deadline now, without treating the error as a release receipt.
          stop();
          message(issue.text);
          return;
        }
        silentRoute.set(player?.silentRoute?.() === true);
        ownerCheck = setTimeout(checkOwner, 100);
      }
      if (output || disk.memorySpeech) checkOwner();
      const monitor = playback = monitorVoice(
        progress => player = direct
          ? playPcm(direct, bytes, progress)
          : disk.playSpeech!(audio, 1, 1, progress),
        () => {
          if (live()) started.set(true);
        },
      );
      // Install immediately, before the first await: even two clicks in
      // one turn must wait for the very same close/dispose receipt.
      const barrier = player && (output || player.released) ? monitor.done.then(() => awaitOutput(player!)) : undefined;
      if (barrier) {
        const review: OutputReview = { recovered: false };
        outputReviews.set(session.repo, review);
        release = barrier;
        void barrier.then(problem => {
          if (release !== barrier) return;
          lockedOutput = problem;
          if (!problem) {
            outputReviews.delete(session.repo);
            release = undefined;
            if (stopping) clearWarning();
          }
          stopping = false;
          if (problem && player?.confirmedRelease) {
            // Keep the original barrier resolved with its error. Already
            // queued play/record intents must fail even if proof races them.
            // Both are already-published promises, never poll a second time.
            // done=false is normal for cancellation; rejection is not.
            const owner = player;
            void Promise.all([player.confirmedRelease, player.done]).then(([ok]) => {
              if (ok !== true || release !== barrier || outputReviews.get(session.repo) !== review) return;
              try {
                if (owner.failure && owner.failure() !== 0) return;
              } catch { return; }
              outputReviews.delete(session.repo);
              release = undefined;
              lockedOutput = "";
              review.recovered = true;
              clearWarning();
              review.update?.();
            }, () => { /* Rejected evidence leaves the fence in place. */ });
          }
          // A stop can also cancel the request queued behind this barrier.
          // Report via the window, without touching a different book’s draft.
          if (problem && !live()) {
            const warning = (playbackIssue(player)?.text ?? "") + problem;
            if (disk.audioWarning || current()) warn(warning);
          }
        });
      }
      const result = await monitor.done;
      const locked = barrier && await barrier;
      if (!live()) {
        // A plain stop still needs to surface a failed drop or close. A
        // superseding request owns its own message and release check.
        const problem = player?.problem?.();
        if (!locked && problem && current() && id + 1 === playId && result === "cancelled") message(problem);
        return;
      }
      const issue = playbackIssue(player);
      if (locked) return warn((issue?.text ?? "") + locked);
      if (result === "end" || result === "cancelled") return;
      playback = undefined;
      playing.set(false);
      const detail = player?.problem?.();
      if (detail) return message(detail);
      if (direct) {
        message(result === "failed"
          ? "语音输出失败，请检查默认音频输出"
          : "语音输出超时，请检查默认音频输出后重试");
        return;
      }
      if (issue && (!issue.inspect || !disk.voiceCheck)) return message(issue.text);
      if (disk.memorySpeech && !disk.voiceCheck)
        return message(result === "startup" || result === "stalled"
          ? "语音播放超时，已停止，请检查音频输出后重试"
          : "语音播放失败，请检查音频格式和输出设备");
      // Diagnose the decoder route only. Never try a second player.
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
      const advice = issue ? "请检查 GStreamer 和音频输出。" : "请检查音频设备或重新导入。";
      message((issue?.text ?? problem) + (reason || advice));
    } catch {
      if (live()) message("无法读取语音，请重新导入");
    } finally {
      if (id === playId) stop();
    }
  }
  async function persist() {
    const m = pending();
    return m && session.repo.stageAttachment(() => store.put(m.type, m.bytes));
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
    recording: {
      ...recording,
      begin,
      cancel() {
        if (waitingForMic) stop();
        recording.cancel();
      },
      leave() {
        if (waitingForMic) stop();
        return recording.leave();
      },
      prepareExit,
    },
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
    silentRoute,
    allowBookChange,
    detach,
    started,
    image,
    review,
    reclaim,
    pocket,
    persist,
    confirm: store.confirm,
    discard: store.discard,
  };
}
