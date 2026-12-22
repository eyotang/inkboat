import { readSpeech, writeSpeech } from "./speechArchive.ts";
import type { SpeechBank } from "../core/speechPresets.ts";
import type { Library } from "../core/library.ts";
import {
  captureListening,
  resolveListening,
  type ListeningVisit,
} from "../core/listeningPosition.ts";
import { sleepOptions, supportedVoice, controls } from "../core/reading.ts";
import { audioControls } from "../core/speech.ts";
import { positionKey, findPositionIndex } from "../core/writingPosition.ts";

type Book = Library["books"][number];
type Settings = Record<string, string>;
type Row = Record<string, unknown>;
type Fingerprint = (s: string) => string;
export type ListeningSnapshot = {
  speech?: SpeechBank;
  rows: ListeningVisit[];
  options: ReturnType<typeof controls>;
  audio: ReturnType<typeof audioControls>;
  fingerprint: Fingerprint;
};
const last = "ew-listening-last-book",
  positions = "ew-listening-positions",
  finished = "ew-listening-finished-chapters",
  config = "ew-listening-settings";
const sleep = ["off", "15", "30", "45", "60", "chapter"];
const object = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
function read(raw?: string): Row | undefined {
  if (raw === undefined) return {};
  try {
    const v = JSON.parse(raw);
    if (object(v)) return v;
  } catch {}
}
function playback(row: Row) {
  const normalized = (v: unknown, min: number, max: number) =>
    Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Number(v))) : 1;
  const speed = Math.round(normalized(row.rate, 0.5, 2) * 100) / 100;
  const voice = [row.voiceName, row.voiceId].find(
    (v): v is string => typeof v === "string" && supportedVoice(v),
  );
  const options = controls(
    JSON.stringify({
      continuous: row.autoNextChapter,
      title: row.readChapterTitle,
      gap: Number(row.chapterGapMs ?? 800),
      sleepDefault:
        sleepOptions[sleep.indexOf(String(row.sleepTimerDefault))] ?? "关闭",
    }),
  );
  const audio = {
    speed,
    pitch: normalized(Number(row.pitch) || 1, 0.5, 2),
    volume: Math.round(normalized(row.volume, 0, 1) * 100) / 100,
    cache: row.cacheEnabled !== false,
  };
  return {
    options,
    audio,
    preferences: { rate: Math.round(speed * 180), ...(voice ? { voice } : {}) },
    cloud: row.engine === "cloud" || row.engine === "openai-speech",
  };
}
export function readListening(
  settings: Settings,
  books: Book[],
  now = Date.now(),
) {
  const cfg = read(settings[config]);
  const playbackSettings = cfg && settings[config] ? playback(cfg) : undefined;
  const points = read(settings[positions]),
    done = read(settings[finished]);
  const visits: {
    owner: number;
    index: number;
    body: boolean;
    time: number;
    recent: boolean;
  }[] = [];
  for (const [owner, b] of books.entries()) {
    const id = (b as Book & { legacy?: { book?: { id?: number } } }).legacy
      ?.book?.id;
    if (id == null) continue;
    const row = points?.[id],
      ids = done?.[id];
    const complete = new Set(
      Array.isArray(ids) ? ids.slice(-2000).map(Number) : [],
    );
    const recent = String(id) === settings[last];
    let found = false;
    for (const [index, c] of b.chapters.entries()) {
      const cid = (c as typeof c & { legacy?: { chapter?: { id?: number } } })
        .legacy?.chapter?.id;
      if (cid == null) continue;
      if (complete.has(Number(cid))) c.listened = true;
      if (
        !object(row) ||
        String(row.bookId ?? id) !== String(id) ||
        String(row.chapterId) !== String(cid)
      )
        continue;
      const time = Number(row.updatedAt);
      if (!Number.isFinite(time) || time < now - 180 * 86400000) continue;
      const at = resolveListening(
        c,
        row,
        playbackSettings?.options.title ?? true,
      );
      if (!at) continue;
      c.listen = at.offset;
      if (row.finished === true) c.listened = true;
      visits.push({ owner, index, body: at.body, time, recent });
      found = true;
    }
    if (recent && !found)
      visits.push({ owner, index: 0, body: false, time: now, recent });
  }
  visits.sort((a, b) => Number(b.recent) - Number(a.recent) || b.time - a.time);
  return {
    visits: visits.slice(0, 100),
    playback: playbackSettings,
    speech: readSpeech(settings, cfg ?? {}),
  };
}
export function importedVisits(
  transfer: ReturnType<typeof readListening>,
  books: Book[],
  fingerprint: Fingerprint,
): ListeningVisit[] {
  return transfer.visits.flatMap(({ owner, index, body, time }) => {
    const b = books[owner],
      c = b?.chapters[index];
    if (!c) return [];
    const chapter = positionKey(b, c, fingerprint);
    return chapter
      ? [
          {
            book: b.localBookId,
            created: b.profile?.created ?? 0,
            index,
            chapter,
            body,
            time,
          },
        ]
      : [];
  });
}
export function listeningWriter(
  settings: Settings,
  p: Library["preferences"],
  snapshot: ListeningSnapshot,
) {
  const { options, audio, rows, fingerprint } = snapshot;
  const points = read(settings[positions]),
    done = read(settings[finished]),
    cfg = read(settings[config]);
  if (!points || !done || !cfg) throw Error("听书设置格式异常");
  delete settings[last];
  const entries = new Map(rows.map((r) => [r.book, r]));
  return {
    save(b: Book, id: string, ids: Map<Book["chapters"][number], number>) {
      const visit = entries.get(b.localBookId);
      const finishedIds = b.chapters
        .filter(
          (c) => c.listened || (!!c.body.length && c.listen === c.body.length),
        )
        .map((c) => ids.get(c))
        .filter((v) => v != null);
      if (finishedIds.length) done[id] = finishedIds.slice(-2000);
      else delete done[id];
      delete points[id];
      if (!visit || visit.created !== (b.profile?.created ?? 0)) return;
      const index = findPositionIndex(
        b,
        visit.chapter,
        visit.index,
        fingerprint,
      );
      const c = b.chapters[index],
        cid = ids.get(c);
      if (!c || cid == null) return;
      if (visit === rows[0]) settings[last] = id;
      const point = captureListening(c, !!visit.body, options.title);
      if (point)
        points[id] = {
          ...point,
          bookId: id,
          chapterId: cid,
          updatedAt: visit.time ?? Date.now(),
        };
    },
    finish() {
      for (const [key, map] of [
        [positions, points],
        [finished, done],
      ] as const) {
        if (Object.keys(map).length) settings[key] = JSON.stringify(map);
        else delete settings[key];
      }
      const service = snapshot.speech
        ? writeSpeech(settings, snapshot.speech)
        : { engine: "system" };
      settings[config] = JSON.stringify({
        ...cfg,
        ...service,
        voiceId: "",
        voiceName: p.voice,
        rate:
          service.engine === "cloud"
            ? audio.speed
            : Math.round((p.rate / 180) * 100) / 100,
        pitch: audio.pitch,
        volume: audio.volume,
        autoNextChapter: options.continuous,
        readChapterTitle: options.title,
        chapterGapMs: options.gap,
        sleepTimerDefault:
          sleep[sleepOptions.indexOf(options.sleepDefault ?? "关闭")],
        cacheEnabled: audio.cache,
      });
    },
  };
}
