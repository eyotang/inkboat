import { volumeOrder, type Library } from "./library.ts";
type Book = Library["books"][number];
export type Section = NonNullable<Book["sectionTrash"]>[number];

function names(book: Book) {
  // The visible directory groups by title. Preserve every original occurrence.
  const result = [...(book.volumeNames ?? [])];
  const listed = new Set(result);
  for (const name of volumeOrder(book))
    if (!listed.has(name)) result.push(name);
  return result;
}

export function sectionAt(
  book: Book,
  kind: Section["kind"],
  index: number,
): Section | undefined {
  const volume =
    kind === "chapter"
      ? book.chapters[index]?.volume
      : volumeOrder(book)[index];
  if (volume === undefined) return;
  return {
    kind,
    volume,
    positions: names(book).flatMap((v, i) => (v === volume ? [i] : [])),
    rows: book.chapters.flatMap((chapter, at) =>
      (kind === "chapter" ? at === index : chapter.volume === volume)
        ? [{ at, chapter }]
        : [],
    ),
    selected: book.index,
    removedAt: Date.now(),
  };
}

export function sectionTitle(item: Section) {
  return item.kind === "chapter" ? item.rows[0].chapter.title : item.volume;
}

export function checkSection(book: Book, item: Section, title?: string) {
  if (
    item.rows.some(
      (row) =>
        book.chapters[row.at] !== row.chapter ||
        row.chapter.volume !== item.volume,
    ) ||
    (item.kind === "volume" &&
      (!names(book).includes(item.volume) ||
        book.chapters.filter((c) => c.volume === item.volume).length !==
          item.rows.length))
  )
    return "目录已变化，请重新选择";
  if (item.rows.some((row) => row.chapter.step))
    return "请先完成或跳过相关章节的逐章队列";
  if (title !== undefined) {
    if (!title.trim() || /[\r\n]/.test(title)) return "请输入单行名称";
    if (
      item.kind === "volume" &&
      title.trim() !== item.volume &&
      volumeOrder(book).includes(title.trim())
    )
      return "已有同名分卷，请换一个卷名";
  }
  return "";
}

// Original rows are kept untouched for ZIP round trips. Only remember how their
// titles project into the active manuscript, including a temporarily hidden group.
function retitle(book: Book, from: string, to: string | null) {
  const originals = (
    book as Book & { legacy?: { volumes?: { payload: string }[] } }
  ).legacy?.volumes;
  if (!Array.isArray(originals)) return;
  let alias = book.volumeAliases?.find((a) => a.title === from);
  if (
    !alias &&
    !book.volumeAliases?.some((a) => a.source === from) &&
    originals.some((row) => JSON.parse(row.payload).title === from)
  ) {
    alias = { source: from, title: from };
    (book.volumeAliases ??= []).push(alias);
  }
  if (alias) {
    alias.title = to;
    return alias.source;
  }
}

export function renameSection(book: Book, item: Section, value: string) {
  const reason = checkSection(book, item, value);
  if (reason) return reason;
  const title = value.trim();
  if (sectionTitle(item) === title) return "";
  if (item.kind === "chapter") item.rows[0].chapter.title = title;
  else {
    retitle(book, item.volume, title);
    const summary = book.materials?.volumes?.find(
      (v) => v.title === item.volume,
    );
    if (summary) summary.title = title;
    const plan = book.prosePlan?.volumes.find((v) => v.title === item.volume);
    if (plan) plan.title = title;
    book.volumeNames = names(book).map((v) => (v === item.volume ? title : v));
    for (const row of item.rows) row.chapter.volume = title;
    // A chapter deleted separately still belongs to this volume. Reusing its
    // old name for another volume must not redirect the recovery.
    for (const recycled of book.sectionTrash ?? []) {
      if (recycled.kind !== "chapter" || recycled.volume !== item.volume)
        continue;
      recycled.volume = title;
      recycled.rows[0].chapter.volume = title;
    }
  }
  return "";
}

export function recycleSection(book: Book, item: Section) {
  const reason = checkSection(book, item);
  if (reason) return reason;
  const current = book.chapters[book.index];
  const volumes = names(book);
  if (item.kind === "volume") {
    const source = retitle(book, item.volume, null);
    if (source !== undefined) item.sourceVolume = source;
    const summaries = book.materials?.volumes;
    const pos = summaries?.findIndex((v) => v.title === item.volume) ?? -1;
    if (summaries && pos >= 0)
      item.volumeSummary = summaries.splice(pos, 1)[0].summary;
    const plans = book.prosePlan?.volumes;
    const planned = plans?.findIndex((v) => v.title === item.volume) ?? -1;
    if (plans && planned >= 0) item.volumePlan = plans.splice(planned, 1)[0];
    book.volumeNames = volumes.filter((v) => v !== item.volume);
  } else book.volumeNames = volumes;
  const removed = new Set(item.rows.map((row) => row.chapter));
  book.chapters = book.chapters.filter((c) => !removed.has(c));
  const selected = book.chapters.indexOf(current);
  book.index =
    selected >= 0
      ? selected
      : Math.max(0, Math.min(item.rows[0]?.at ?? 0, book.chapters.length - 1));
  item.removedAt = Date.now();
  (book.sectionTrash ??= []).unshift(item);
  return "";
}

export function restoreName(book: Book, item: Section) {
  if (item.kind === "chapter") return item.volume;
  const taken = new Set(volumeOrder(book));
  if (!taken.has(item.volume)) return item.volume;
  let name = item.volume + "（恢复）";
  for (let n = 2; taken.has(name); n++)
    name = item.volume + "（恢复 " + n + "）";
  return name;
}

export function restoreSection(book: Book, item: Section) {
  if (!book.sectionTrash?.includes(item)) return false;
  const title = restoreName(book, item);
  if (item.kind === "volume" && item.volumeSummary !== undefined) {
    const materials = (book.materials ??= {});
    materials.volumes = [
      ...(materials.volumes ?? []),
      { title, summary: item.volumeSummary },
    ];
  }
  const volumes = names(book);
  if (!volumes.includes(title)) {
    for (const at of item.positions) volumes.splice(at, 0, title);
    book.volumeNames = volumes;
  }
  if (item.kind === "volume" && item.volumePlan) {
    // ZIP export restores recycled sections on a temporary shallow copy.
    // The live plan and the saved item must both stay untouched.
    const plan = book.prosePlan ?? {
      targetWords: "",
      chapterTargetWords: "",
      perspective: book.profile?.perspective ?? "",
      settings: "",
      volumes: [],
    };
    const restored = plan.volumes.filter((v) => v.title !== title);
    restored.push({ ...item.volumePlan, title });
    const rank = new Map(volumes.map((v, index) => [v, index]));
    restored.sort(
      (a, b) =>
        (rank.get(a.title) ?? Infinity) - (rank.get(b.title) ?? Infinity),
    );
    book.prosePlan = { ...plan, volumes: restored };
  }
  if (item.sourceVolume !== undefined) {
    const alias = book.volumeAliases?.find(
      (a) => a.source === item.sourceVolume,
    );
    if (alias) alias.title = title;
  }
  // Inserting the original objects preserves formats, history, source IDs,
  // bookmarks and accounting. Never replace a chapter that reused its title.
  for (const { at, chapter } of item.rows) {
    chapter.volume = title;
    book.chapters.splice(at, 0, chapter);
  }
  if (book.prosePlan && item.rows.length) {
    // Another volume can grow while this one is recycled. The original
    // absolute indices no longer identify the boundary between volumes.
    const rank = new Map(volumes.map((v, index) => [v, index]));
    book.chapters.sort((a, b) => rank.get(a.volume)! - rank.get(b.volume)!);
  }
  const restored =
    item.rows.find((row) => row.at === item.selected) ?? item.rows[0];
  if (restored) book.index = book.chapters.indexOf(restored.chapter);
  book.sectionTrash.splice(book.sectionTrash.indexOf(item), 1);
  return true;
}
