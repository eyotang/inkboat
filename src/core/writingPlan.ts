// The plan uses the book ledger for words. Only elapsed time belongs to this
// session clock. Read it on demand so hiding the panel does not stop tracking.
const grace = 2000;
export type SessionTime = { start: number; last: number; idle: number };
export function typedAt(
  previous: SessionTime | null,
  now: number,
): SessionTime {
  if (!previous) return { start: now, last: now, idle: 0 };
  const last = Math.max(now, previous.last);
  return {
    start: previous.start,
    last,
    idle: previous.idle + Math.max(0, last - previous.last - grace),
  };
}
export function writingTime(
  time: SessionTime | null,
  now: number,
  words: number,
) {
  if (!time)
    return { status: "静待落笔", words: 0, speed: 0, writing: 0, idle: 0 };
  const elapsed = Math.max(time.last, now) - time.start;
  const idle = Math.floor(
    (time.idle + Math.max(0, now - time.last - grace)) / 1000,
  );
  const writing = Math.max(0, Math.floor(elapsed / 1000) - idle);
  return {
    status: now - time.last > 10000 ? "笔尖小憩" : "静心书写中",
    words,
    speed: writing ? Math.round((words * 3600) / writing) : 0,
    writing,
    idle,
  };
}
export function duration(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
// Only inserted, non-blank manuscript characters begin or resume the clock.
// A deletion, cut, paste, model output or formatting transaction does not.
export function typedText(before: string, after: string) {
  let start = 0,
    end = after.length,
    prior = before.length;
  while (end > 0 && prior > 0 && after[end - 1] === before[prior - 1]) {
    end--;
    prior--;
  }
  while (start < end && start < prior && before[start] === after[start])
    start++;
  return /\S/.test(after.slice(start, end));
}

export function planProgress(target: number, today: number | null) {
  const written = today ?? 0,
    ratio = target ? written / target : 0;
  const raw = Math.round(100 * ratio),
    achieved = ratio >= 1;
  const degrees = achieved ? 360 : Math.round(ratio * 3600) / 10;
  const theta = ((180 + degrees) * Math.PI) / 180;
  const footer =
    today === null
      ? ["今日部分旧记录无法补算", "", ""]
      : !target
        ? ["设个今日计划，", "", "落笔生花"]
        : achieved
          ? raw > 100
            ? ["今日超额 ", raw - 100 + "%", "，笔耕不辍"]
            : ["今日计划", "达成", "，笔耕不辍"]
          : !written
            ? ["今日尚未动笔，", "", "静待墨香"]
            : ["今日已完成 ", raw + "%", "，笔耕不辍"];
  return {
    target,
    written,
    available: today !== null,
    percent: Math.min(100, raw),
    raw,
    achieved,
    remaining: Math.max(0, target - written),
    footer,
    degrees,
    tip:
      degrees > 8 && !achieved
        ? { x: 116 + 93 * Math.sin(theta), y: 116 - 93 * Math.cos(theta) }
        : null,
  };
}

export const formatWords = (n: number) =>
  String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export function dailyTarget(raw: string) {
  if (!/^\d+(?:\.\d+)?$/.test(raw.trim())) return null;
  return Math.min(20000, Math.max(100, Math.round(Number(raw))));
}
export type PlanPoint = { x: number; y: number };
export function panelPosition(pos: PlanPoint, width: number, height: number) {
  return {
    left: Math.max(12, Math.min(width - 340, pos.x)),
    top: Math.max(12, Math.min(height - 620, pos.y)),
  };
}
