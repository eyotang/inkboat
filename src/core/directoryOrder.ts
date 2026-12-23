import { volumeOrder, type Library } from "./library.ts";
import { ordinal } from "./chapterNumber.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
export type SortMode =
  | "current_title"
  | "current_create"
  | "all_title"
  | "volume_title";

export function chapterCreated(c: Chapter) {
  if (c.created) return c.created;
  const raw = (c as Chapter & { legacy?: { chapter?: { payload?: string } } })
    .legacy?.chapter?.payload;
  if (!raw) return 0;
  try {
    const created = JSON.parse(raw).createTime;
    const value = new Date(created).getTime();
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

// The directory displays one row for equal volume names. Retain the original
// multiplicity for the archive and keep an emptied source volume visible.
export function orderedVolumes(owner: Book, names: string[]) {
  const counts = new Map<string, number>();
  for (const name of owner.volumeNames ?? [])
    counts.set(name, (counts.get(name) ?? 0) + 1);
  return names.flatMap((name) =>
    Array<string>(counts.get(name) ?? 1).fill(name),
  );
}

function numberIn(title: string, unit: "卷" | "章") {
  const match = title.match(
    unit === "章"
      ? /第\s*(\d+|[零一二三四五六七八九十百千万]+)\s*章/
      : /第\s*(\d+|[零一二三四五六七八九十百千万]+)\s*卷/,
  );
  return (match && ordinal(match[1])) ?? Infinity;
}

export function sortDirectory(owner: Book, mode: SortMode, volume?: string) {
  if (owner.chapters.some((c) => c.step)) return "请先完成或跳过逐章队列";
  const names = volumeOrder(owner);
  const current = owner.chapters[owner.index];
  const target = volume ?? current?.volume;
  const unit = mode === "volume_title" ? "卷" : "章";
  const numbers = new Map<string, number>();
  function number(title: string) {
    if (!numbers.has(title)) numbers.set(title, numberIn(title, unit));
    return numbers.get(title)!;
  }
  const compare = (a: string, b: string) =>
    number(a) - number(b) ||
    a.localeCompare(b, "zh-CN", { numeric: true, sensitivity: "base" });
  if (mode === "volume_title") {
    if (!names.length) return "当前作品没有可排序分卷";
    names.sort(compare);
    owner.volumeNames = orderedVolumes(owner, names);
    const rank = new Map(names.map((name, i) => [name, i]));
    owner.chapters.sort((a, b) => rank.get(a.volume)! - rank.get(b.volume)!);
  } else {
    if (
      mode !== "all_title" &&
      (target === undefined || !names.includes(target))
    )
      return "请先选择一个章节或分卷";
    const groups = new Map<string, number[]>();
    owner.chapters.forEach((c, i) => {
      if (mode !== "all_title" && target !== c.volume) return;
      if (!groups.has(c.volume)) groups.set(c.volume, []);
      groups.get(c.volume)!.push(i);
    });
    if (!groups.size)
      return mode === "all_title"
        ? "当前作品没有可排序章节"
        : "当前卷没有可排序章节";
    for (const positions of groups.values()) {
      const rows = positions.map((i) => owner.chapters[i]);
      if (mode === "current_create") {
        const times = new Map(rows.map((c) => [c, chapterCreated(c)]));
        rows.sort((a, b) => times.get(a)! - times.get(b)!);
      } else rows.sort((a, b) => compare(a.title, b.title));
      positions.forEach((p, i) => (owner.chapters[p] = rows[i]));
    }
  }
  owner.index = current ? owner.chapters.indexOf(current) : 0;
  return "";
}

export function volumeEnd(owner: Book, volume: string) {
  const last = owner.chapters.findLastIndex((c) => c.volume === volume);
  if (last >= 0) return last + 1;
  const names = volumeOrder(owner);
  const following = new Set(names.slice(names.indexOf(volume) + 1));
  const at = owner.chapters.findIndex((c) => following.has(c.volume));
  return at < 0 ? owner.chapters.length : at;
}

// The sidebar uses the reference implementation's drop semantics. Dropping a chapter onto
// a folder puts it first; dropping onto a row takes that row's in-volume index.
export function moveInDirectory(
  owner: Book,
  from: number,
  kind: "chapter" | "volume",
  to: number,
  append = false,
) {
  const chapters = owner.chapters;
  const source = chapters[from],
    current = chapters[owner.index];
  const names = volumeOrder(owner);
  const target = kind === "chapter" ? chapters[to]?.volume : names[to];
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    !source ||
    target === undefined
  )
    return false;
  if ((kind === "chapter" && from === to) || source.step) return false;
  const volumes = orderedVolumes(owner, names);
  const before =
    kind === "chapter"
      ? chapters[to]
      : chapters.find((c) => c.volume === target);
  if (before === source && !append) return false;
  owner.volumeNames = volumes;
  const same = target === source.volume;
  chapters.splice(from, 1);
  source.volume = target;
  const at =
    append || !before
      ? volumeEnd(owner, target)
      : same && kind === "chapter"
        ? to
        : chapters.indexOf(before);
  chapters.splice(at, 0, source);
  owner.index = chapters.indexOf(current);
  return true;
}
