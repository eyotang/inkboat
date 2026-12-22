export const voices = ["Tingting", "Sinji", "Meijia", "Samantha"];
export const rateOptions = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const mandarin = [
  "Tingting",
  ...[
    "Eddy",
    "Flo",
    "Grandma",
    "Grandpa",
    "Reed",
    "Rocko",
    "Sandy",
    "Shelley",
  ].map((name) => name + " (中文（中国大陆）)"),
];
export const supportedVoice = (name: string) =>
  voices.includes(name) || mandarin.includes(name);
export const validRate = (n: number) =>
  Number.isSafeInteger(n) && n >= 90 && n <= 360;
export const rates = [140, 180, 220, 260];
export function segment(text: string, start: number) {
  let end = Math.min(text.length, start + 120);
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  const sample = text.slice(start, end);
  if (end < text.length) {
    const breakAt = Math.max(
      ...["。", "！", "？", "\n", ". ", "；"].map((s) => sample.lastIndexOf(s)),
    );
    if (breakAt >= 20) end = start + breakAt + 1;
  }
  return {
    end,
    value: text
      .slice(start, end)
      .replaceAll("[[", "［［")
      .replaceAll("\0", " "),
  };
}

// UTF-16 offsets preserve existing chapter.listen records, including records
// from the older 120-character player. Keep the displayed text untouched.
const silent = /[\s\u200b-\u200d\ufeff]/u;
const soft = /[，、；：,;:]/u;
export function sentenceStarts(text: string, archive = false) {
  const starts: number[] = [];
  let begin = 0,
    depth = 0;
  function emit(boundary: number) {
    let end = boundary;
    if (archive) while (end > begin && silent.test(text[end - 1])) end--;
    while (begin < end) {
      while (begin < end && silent.test(text[begin])) begin++;
      if (begin === end) break;
      starts.push(begin);
      if (end - begin <= 120) break;
      let cut = begin + 120;
      // v2 counts punctuation immediately after the limit in the previous
      // segment. Actual speech requests must still fit the 120-unit limit.
      for (let j = archive ? cut : cut - 1; j > begin + 60; j--)
        if (soft.test(text[j])) {
          cut = j + 1;
          break;
        }
      if (/[\uD800-\uDBFF]/.test(text[cut - 1])) cut--;
      begin = cut;
    }
    begin = boundary;
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\r" || ch === "\n") {
      emit(i + 1);
      depth = 0;
      continue;
    }
    if (/[“「『‘]/u.test(ch)) {
      depth++;
      continue;
    }
    if (/[”」』’]/u.test(ch)) {
      depth = Math.max(0, depth - 1);
      if (!depth && !soft.test(text[i - 1]) && !soft.test(text[i + 1]))
        emit(i + 1);
      continue;
    }
    if (depth) continue;
    if (ch === "…" && text[i + 1] === "…") {
      emit(i + 2);
      i++;
    } else if (
      /[。！？!?；;]/u.test(ch) &&
      !(
        /[a-z0-9]/i.test(text[i - 1] ?? "") &&
        /[a-z0-9]/i.test(text[i + 1] ?? "")
      )
    )
      emit(i + 1);
  }
  emit(text.length);
  return starts;
}
export function includesHeading(text: string, title: string, enabled: boolean) {
  return (
    enabled &&
    !!title.trim() &&
    !!text.trim() &&
    !text.trimStart().startsWith(title.trim())
  );
}

export function sentenceIndex(starts: number[], offset: number) {
  let low = 0,
    high = starts.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (starts[middle] <= offset) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}
export const sentenceText = (text: string, starts: number[], index: number) =>
  starts[index] === undefined
    ? ""
    : text
        .slice(starts[index], starts[index + 1])
        .replace(/[\u200b-\u200d\ufeff]/g, "")
        .trim();

export const sleepOptions = [
  "关闭",
  "15 分钟",
  "30 分钟",
  "45 分钟",
  "60 分钟",
  "本章结束后",
] as const;
export type SleepMode = (typeof sleepOptions)[number];
export const intervals = [0, 800, 2000];
export const defaults: {
  continuous: boolean;
  title: boolean;
  gap: number;
  sleepDefault?: SleepMode;
} = { continuous: true, title: true, gap: 800 };
export function controls(raw: string | null): typeof defaults {
  const parsed = raw ? JSON.parse(raw) : null;
  return {
    continuous: parsed?.continuous !== false,
    title: parsed?.title !== false,
    gap: intervals.includes(parsed?.gap) ? Number(parsed.gap) : defaults.gap,
    ...(sleepOptions.includes(parsed?.sleepDefault)
      ? { sleepDefault: parsed.sleepDefault }
      : {}),
  };
}

// The macOS Speech Synthesis Manager accepts relative semitones via pbas.
// Always escape manuscript commands before prefixing trusted controls.
export function localSpeech(
  text: string,
  voice: string,
  rate: number,
  pitch = 1,
  volume = 1,
) {
  if (
    !supportedVoice(voice) ||
    !validRate(rate) ||
    text.length > 120 ||
    !Number.isFinite(pitch) ||
    pitch < 0.5 ||
    pitch > 2 ||
    !Number.isFinite(volume) ||
    volume < 0 ||
    volume > 1
  )
    throw Error("朗读设置无效");
  const delta = 12 * Math.log2(pitch);
  return (
    (pitch === 1
      ? ""
      : "[[pbas " + (delta > 0 ? "+" : "") + delta.toFixed(2) + "]]") +
    (volume === 1 ? "" : "[[volm " + volume.toFixed(2) + "]]") +
    text.replaceAll("[[", "［［").replaceAll("\0", " ")
  );
}
