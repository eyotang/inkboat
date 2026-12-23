import {
  serializeBank,
  storedBank,
  type SpeechBank,
} from "../core/speechPresets";
import { cleanup, computed, effect, signal, untracked } from "nsh";
import {
  segment,
  validRate,
  supportedVoice,
  includesHeading,
  mandarin,
  sentenceStarts,
  sentenceIndex,
  sentenceText,
  controls,
  defaults,
  sleepOptions,
  type SleepMode,
} from "../core/reading";
import type { ListeningVisit } from "../core/listeningPosition";
import { createListeningHistory, validVisits } from "./listeningHistory";
import { createCloudSpeech } from "./cloudSpeech";
import {
  audioControls,
  sampleLine,
  speechError,
  type Synthesize,
} from "../core/speech";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import type { Navigation } from "./navigation";
export function createReading(
  session: Session,
  disk: Desktop,
  nav: Navigation,
  synthesize?: Synthesize,
) {
  const { b, data, ready, edit } = session;
  const prefs = () => data().preferences;
  const cloud = createCloudSpeech(disk, synthesize, interrupt);
  const previewing = signal(false);
  const message = signal(""),
    playing = signal(false),
    position = signal(0),
    speakingTitle = signal(false),
    waiting = signal(false),
    failed = signal(false);
  const options = signal({ ...defaults }),
    sleep = signal<SleepMode>("关闭"),
    seconds = signal(0);
  const key = "listening.controls.v1";
  const controlsReady = signal(false);
  let sleepInitialized = false;
  let changed = false;
  let settingsWrite = Promise.resolve();
  const initialControls = disk.storage
    .getItem(key)
    .then((value) => {
      if (!changed) options.set(controls(value));
    })
    .catch(() => message.set("未能读取听书设置，已使用默认值"))
    .finally(() => controlsReady.set(true));
  function configure(change: Partial<typeof defaults>) {
    changed = true;
    options.set(controls(JSON.stringify({ ...options(), ...change })));
    if (page() && change.title !== undefined && !c().listen)
      history.mark(history.index(), true);
    const raw = JSON.stringify(options());
    const result = settingsWrite.then(() => disk.storage.setItem(key, raw));
    settingsWrite = result.catch(() => message.set("本次听书设置未能保存"));
    if (waiting() && !options().continuous) pause();
    return result;
  }
  const page = () => nav.shelf() && nav.homePage() === "听书";
  // Do not split the manuscript into sentences during ordinary typing.
  const history = createListeningHistory(session, disk, page, (text) =>
    message.set(text),
  );
  const c = () => b().chapters[history.index()] ?? session.c();
  const installed = signal(["Tingting"]);
  const refreshing = signal(false);
  async function refreshVoices() {
    if (refreshing()) return;
    refreshing.set(true);
    try {
      const available = await disk.listVoices?.();
      if (available)
        installed.set(mandarin.filter((id) => available.includes(id)));
    } catch {
      message.set("无法读取系统音色，保留上次结果");
    } finally {
      refreshing.set(false);
    }
  }
  const inline = signal(false);
  const inEditor = () => !nav.shelf() && !nav.panel() && !nav.richVisible();
  const mode = () =>
    page()
      ? "reader"
      : !nav.shelf() && nav.panel()
        ? "tools"
        : inline() && inEditor()
          ? "inline"
          : "";
  const text = computed(() => c().body);
  const starts = computed(() => (mode() ? sentenceStarts(text()) : []));
  const line = (index: number) => sentenceText(text(), starts(), index);
  const finished = () =>
    !!text().length &&
    c().listen === text().length &&
    (!playing() || waiting());
  const index = () =>
    sentenceIndex(starts(), playing() ? position() : c().listen);
  const heading = computed(
    () =>
      page() &&
      starts().length > 0 &&
      includesHeading(text(), c().title, options().title),
  );
  const total = () => starts().length + Number(heading());
  const cursor = () =>
    heading()
      ? (playing() ? speakingTitle() : !c().listen && !history.body())
        ? 0
        : index() + 1
      : index();
  const hasNext = () => history.index() + 1 < b().chapters.length;
  const hasPrevious = () => history.index() > 0;
  let current: ReturnType<Desktop["speak"]> | undefined;
  let generation = 0;
  let owner: ReturnType<typeof c> | undefined;
  let source = "",
    location = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  let expiresAt = 0;
  function stop() {
    generation++;
    cloud.stop();
    previewing.set(false);
    try {
      current?.stop();
    } catch {}
    current = undefined;
    playing.set(false);
    inline.set(false);
    waiting.set(false);
    speakingTitle.set(false);
    owner = undefined;
    source = "";
    location = "";
  }
  function record(offset: number, chapter = c()) {
    if (ready() && chapter.listen !== offset && b().chapters.includes(chapter))
      edit(() => {
        if (
          chapter.body.length &&
          (chapter.listen === chapter.body.length ||
            (page() && offset === chapter.body.length))
        )
          chapter.listened = true;
        chapter.listen = offset;
      });
  }
  function pause() {
    if (!playing()) return;
    const offset = position();
    const chapter = owner;
    const valid =
      chapter &&
      (c() === chapter || inline() || location === "reader") &&
      chapter.body === source;
    stop();
    if (valid) record(offset, chapter);
    message.set("已暂停，继续时从本段开始");
  }
  // On wake, a speech completion may arrive before the next timer tick.
  function sleepExpired() {
    if (!expiresAt || Date.now() < expiresAt) return false;
    pause();
    setSleep("关闭");
    message.set("定时已到，已暂停朗读");
    return true;
  }
  function setSleep(value: SleepMode) {
    if (!sleepOptions.includes(value)) return;
    sleepInitialized = true;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    expiresAt = 0;
    sleep.set(value);
    seconds.set(0);
    if (value === "关闭") return;
    if (value === "本章结束后") {
      if (waiting()) {
        pause();
        sleep.set("关闭");
      }
      return;
    }
    expiresAt = Date.now() + Number.parseInt(value, 10) * 60000;
    seconds.set(Math.ceil((expiresAt - Date.now()) / 1000));
    timer = setInterval(() => {
      if (!sleepExpired())
        seconds.set(Math.ceil((expiresAt - Date.now()) / 1000));
    }, 1000);
  }
  function leavePage() {
    interrupt();
    // A visit to the shelf suspends playback. An active timer survives re-entry.
    sleepInitialized = sleep() !== "关闭";
    message.set("");
    failed.set(false);
  }
  // Apply the saved preference once per visit. A manual timer chosen before
  // a slow settings read completes takes priority over the stored default.
  effect(() => {
    if (page() && controlsReady() && !sleepInitialized)
      untracked(() => setSleep(options().sleepDefault ?? "关闭"));
  });
  cleanup(() => {
    stop();
    if (timer !== undefined) clearInterval(timer);
  });
  const valid = () =>
    ready() && mode() === location && c() === owner && source === c().body;
  effect(() => {
    if (playing() && !valid()) {
      pause();
      message.set("切换页面或正文变化，朗读已停止");
    }
  });
  function interrupt() {
    if (previewing()) stop();
    else pause();
  }
  function local(text: string) {
    const { rate, voice } = prefs();
    const { pitch, volume } = cloud.settings();
    return disk.speak(text, voice, rate, pitch, volume);
  }
  function readyVoice() {
    if (!cloud.enabled()) return true;
    const issue =
      speechError(cloud.profile()) ||
      (!cloud.available() ? "当前设备无法播放云端语音" : "");
    if (issue) message.set(issue);
    return !issue;
  }
  async function preview() {
    if (previewing()) {
      stop();
      message.set("试听已停止");
      return;
    }
    if (playing() || !readyVoice()) return;
    const token = ++generation;
    previewing.set(true);
    message.set("");
    const isCloud = cloud.enabled();
    try {
      const next = isCloud
        ? await cloud.prepare([sampleLine], true)
        : undefined;
      if (token !== generation) return;
      if (isCloud && !next) {
        message.set("已取消云端朗读");
        return;
      }
      const clip = next ? await next(sampleLine) : local(sampleLine);
      if (token !== generation) {
        clip.stop();
        return;
      }
      current = clip;
      if (!(await clip.done)) throw Error();
      if (token === generation)
        message.set(isCloud ? "连接成功，试听完成" : "试听完成");
    } catch {
      if (token === generation)
        message.set(
          isCloud
            ? "试听失败，请核对语音配置、凭据及服务额度"
            : "试听失败，请检查本机语音",
        );
    } finally {
      if (token === generation) {
        current = undefined;
        stop();
      }
    }
  }
  function parts(value: string) {
    let cursor = 0;
    const result: string[] = [];
    while (cursor < value.length) {
      const part = segment(value, cursor);
      const phrase = cloud.enabled()
        ? value.slice(cursor, part.end)
        : part.value;
      if (phrase.trim()) result.push(phrase);
      cursor = part.end;
    }
    return result;
  }
  async function play(resume: boolean, readTitle = !resume) {
    if (playing() || !ready() || !mode()) return;
    if (previewing()) stop();
    if (!readyVoice()) {
      inline.set(false);
      failed.set(true);
      return;
    }
    failed.set(false);
    if (!c().body.trim() || !starts().length) {
      message.set("本章暂无正文");
      return;
    }
    const token = ++generation;
    owner = c();
    source = owner.body;
    location = mode();
    const reader = page();
    const isCloud = cloud.enabled();
    const from = resume && owner.listen < source.length ? owner.listen : 0;
    const points = starts();
    const first = sentenceIndex(points, from);
    position.set(points[first]);
    playing.set(true);
    message.set("");
    let lastSaved = Date.now();
    try {
      const headingParts =
        reader && readTitle && heading() ? parts(owner.title.trim()) : [];
      if (reader) {
        speakingTitle.set(!!headingParts.length);
        history.mark(history.index(), !headingParts.length);
      }
      const next = isCloud
        ? await cloud.prepare([
            ...headingParts,
            ...points.slice(first).map((_, i) => line(i + first)),
          ])
        : undefined;
      if (token !== generation || !valid() || sleepExpired()) return;
      if (isCloud && !next) {
        stop();
        message.set("已取消云端朗读");
        return;
      }
      async function speak(value: string) {
        if (token !== generation || !valid() || sleepExpired()) return false;
        const clip = next ? await next(value) : local(value);
        if (token !== generation || !valid()) {
          clip.stop();
          return false;
        }
        current = clip;
        const ok = await clip.done;
        if (token !== generation || !valid()) return false;
        current = undefined;
        if (sleepExpired()) return false;
        if (!ok) throw Error();
        return true;
      }
      if (headingParts.length) {
        speakingTitle.set(true);
        for (const part of headingParts) if (!(await speak(part))) return;
        speakingTitle.set(false);
        history.mark(history.index(), true);
      }
      for (let i = first; i < points.length; i++) {
        position.set(points[i]);
        if (reader && Date.now() - lastSaved >= 15000) {
          record(points[i]);
          lastSaved = Date.now();
        }
        if (!(await speak(line(i))) || token !== generation || !valid()) return;
      }
      position.set(source.length);
      if (!reader) {
        const finished = inline() ? source.length : 0;
        stop();
        record(finished);
        message.set("本章朗读完毕");
        return;
      }
      waiting.set(true);
      record(source.length);
      const sleepNow = sleep() === "本章结束后";
      if (sleepNow) setSleep("关闭");
      if (!sleepNow && options().continuous && hasNext()) {
        if (options().gap)
          await new Promise<void>((resolve) =>
            setTimeout(resolve, options().gap),
          );
        if (token !== generation || !valid() || sleepExpired()) return;
        stop();
        const { chapters } = b();
        const index = history.index();
        let next = index + 1;
        // As in the reference implementation, only automatic playback skips up to three empty chapters.
        while (
          next < chapters.length - 1 &&
          next <= index + 3 &&
          !chapters[next].body.trim()
        )
          next++;
        select(next, true, true);
        if (next < chapters.length - 1 && !chapters[next].body.trim())
          message.set("后面连续多章还没有正文，已暂停自动播放");
        return;
      }
      stop();
      message.set(hasNext() ? "本章听完" : "全书听完");
    } catch {
      if (token !== generation) return;
      pause();
      failed.set(true);
      message.set(
        isCloud
          ? "云端朗读失败，请检查密钥、音色和服务额度"
          : "朗读失败，请检查本机是否已安装所选语音",
      );
    }
  }
  function select(target: number, autoplay = playing(), fromStart = true) {
    if (!page() || !ready() || !b().chapters[target]) return;
    pause();
    history.mark(target, false);
    if (fromStart) record(0);
    message.set("");
    failed.set(false);
    if (autoplay) void play(!fromStart, fromStart || !c().listen);
  }
  function seek(target: number, autoplay = playing()) {
    if (!page() || !ready() || !starts().length) return;
    const at = Math.max(0, Math.min(total() - 1, Math.round(target)));
    stop();
    const title = heading() && at === 0;
    history.mark(history.index(), !title);
    record(title ? 0 : starts()[at - Number(heading())]);
    failed.set(false);
    message.set("");
    if (autoplay) void play(true, title);
  }
  function step(delta: 1 | -1) {
    if (!starts().length) return;
    const at = cursor() + delta;
    if (at >= 0 && at < total()) return seek(at);
    const target = history.index() + delta;
    if (!b().chapters[target]) return;
    const wasPlaying = playing();
    select(target, false);
    seek(delta < 0 ? total() - 1 : 0, wasPlaying);
  }
  function toggle() {
    if (playing()) pause();
    else if (finished())
      select(hasNext() ? history.index() + 1 : 0, true, true);
    else void play(true, heading() && cursor() === 0);
  }
  function playInline() {
    if (!ready() || !inEditor() || playing() || !c().body.trim()) return;
    inline.set(true);
    void play(true, false);
  }
  function update(change: () => void) {
    const restart = playing() && page() && !waiting();
    const restartInline = playing() && inline();
    interrupt();
    edit(change);
    if (restart) void play(true, heading() && cursor() === 0);
    if (restartInline) playInline();
  }
  function adjust(change: Partial<ReturnType<typeof cloud.settings>>) {
    if (cloud.enabled()) {
      cloud.configure(change);
      return;
    }
    const restart = playing() && !waiting(),
      wasInline = inline();
    interrupt();
    cloud.configure(change);
    if (restart) {
      if (wasInline) playInline();
      else void play(true, heading() && cursor() === 0);
    }
  }
  async function snapshot() {
    await Promise.all([initialControls, cloud.ready, history.ready]);
    return {
      rows: history.snapshot(),
      options: options(),
      audio: cloud.settings(),
      speech: cloud.snapshot(),
      fingerprint: disk.fingerprint,
    };
  }
  const rollbackKey = (path: string) =>
    "listening.before." + disk.fingerprint(path);
  async function remember(path: string) {
    const { rows, options, audio, speech } = await snapshot();
    await disk.storage.setItem(
      rollbackKey(path),
      JSON.stringify({ rows, options, audio, speech: serializeBank(speech) }),
    );
  }
  async function previous(path: string) {
    const raw = await disk.storage.getItem(rollbackKey(path));
    if (!raw) return;
    const v = JSON.parse(raw);
    if (!Array.isArray(v?.rows)) return;
    return {
      rows: v.rows.length
        ? validVisits({ ...v.rows[0], prior: v.rows.slice(1) })
        : [],
      options: controls(JSON.stringify(v.options)),
      audio: audioControls(JSON.stringify(v.audio)),
      speech: v.speech ? storedBank(v.speech) : undefined,
    };
  }
  async function restore(
    rows: ListeningVisit[],
    replace: boolean,
    settings?: {
      options: typeof defaults;
      audio: ReturnType<typeof audioControls>;
    },
    speech?: SpeechBank,
  ) {
    await Promise.all([initialControls, cloud.ready, history.ready]);
    const writes = [history.restore(rows, replace)];
    if (speech || replace) {
      writes.push(
        cloud.restore(
          speech ?? { profiles: [], enabled: false, activeId: "" },
          replace,
          settings?.audio,
        ),
      );
    } else if (settings) {
      cloud.enable(false);
      writes.push(cloud.configure(settings.audio));
    }
    if (settings) writes.push(configure(settings.options));
    const results = await Promise.allSettled(writes);
    if (results.some((result) => result.status === "rejected"))
      throw Error("听书设置写入失败");
  }
  return {
    snapshot,
    remember,
    previous,
    restore,
    history,
    drain: () => Promise.all([settingsWrite, history.drain(), cloud.drain()]),
    chapter: c,
    chapterIndex: history.index,
    heading,
    total,
    cursor,
    installed,
    refreshing,
    refreshVoices,
    previewing,
    preview,
    stopPreview: () => {
      if (previewing()) stop();
    },
    adjust,
    cloud,
    message,
    playing,
    inline,
    playInline,
    position,
    play,
    pause,
    options,
    configure,
    failed,
    starts,
    line,
    index,
    finished,
    speakingTitle,
    waiting,
    hasNext,
    hasPrevious,
    seek,
    select,
    step,
    toggle,
    leavePage,
    sleep,
    setSleep,
    seconds,
    voice: (v: string) => {
      if (supportedVoice(v))
        update(() => {
          prefs().voice = v;
        });
    },
    rate: (r: number) => {
      if (cloud.enabled() && validRate(r)) {
        adjust({ speed: r / 180 });
        return;
      }
      if (validRate(r))
        update(() => {
          prefs().rate = r;
        });
    },
  };
}
