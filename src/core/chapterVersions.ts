export type VersionMeta = {
  createdAt?: number;
  title?: string;
  source?: string;
  remark?: string;
  remoteVersion?: number;
  modelCode?: string;
  versionName?: string;
  reviewSnapshot?: {
    requiresAction: boolean;
    issues: { message: string; blocking: boolean }[];
  };
};
export type ChapterVersions = {
  versionMeta?: (VersionMeta | null)[];
  versionBase?: number;
  restoredMark?: { at: number; words: number };
};
type Draft = ChapterVersions & {
  body: string;
  history: string[];
  saved?: number;
};
const timestamp = (n: number) =>
  Number.isSafeInteger(n) && n >= 0 && Number.isFinite(new Date(n).getTime());
export const versionNumber = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
export function validateChapterVersions(c: Draft) {
  const meta = c.versionMeta,
    mark = c.restoredMark;
  if (
    (c.versionBase !== undefined && !versionNumber(c.versionBase)) ||
    (mark !== undefined &&
      (!mark || !timestamp(mark.at) || !versionNumber(mark.words))) ||
    (meta !== undefined &&
      (!Array.isArray(meta) || meta.length > c.history.length))
  )
    throw Error("历史版本数据异常");
  for (const row of meta ?? []) {
    if (row === null) continue;
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      (row.createdAt !== undefined && !timestamp(row.createdAt)) ||
      (row.remoteVersion !== undefined && !versionNumber(row.remoteVersion)) ||
      [row.source, row.title, row.remark, row.modelCode, row.versionName].some(
        (field) => field !== undefined && typeof field !== "string",
      )
    )
      throw Error("历史版本信息异常");
    const review = row.reviewSnapshot;
    if (
      review !== undefined &&
      (!review ||
        typeof review.requiresAction !== "boolean" ||
        !Array.isArray(review.issues) ||
        review.issues.some(
          (item) =>
            !item ||
            typeof item.message !== "string" ||
            typeof item.blocking !== "boolean",
        ))
    )
      throw Error("历史版本审稿信息异常");
  }
}

// Match the source application's countWords, including its UTF-16 length.
export const versionWords = (text: string) => text.replace(/\s+/g, "").length;
export function captureDue(c: Draft, at: number) {
  const words = versionWords(c.body);
  if (!words) return false;
  let last = c.restoredMark;
  if (!last) {
    let index = -1;
    for (const [i, entry] of (c.versionMeta ?? []).entries())
      if (
        entry?.createdAt &&
        entry.createdAt > (c.versionMeta?.[index]?.createdAt ?? 0)
      )
        index = i;
    if (index >= 0)
      last = {
        at: c.versionMeta![index]!.createdAt!,
        words: versionWords(c.history[index]),
      };
    // Older libraries tracked the throttle time but not individual timestamps.
    else if (c.saved && c.history.length)
      last = { at: c.saved, words: versionWords(c.history[0]) };
  }
  return last
    ? at - last.at >= 300000 || Math.abs(words - last.words) >= 200
    : words >= 50;
}

// Keep the original indices for restore, formats and legacy backup round trips.
export function sortedVersions(c: Draft) {
  return c.history
    .map((body, index) => ({
      body,
      index,
      meta: c.versionMeta?.[index] ?? null,
    }))
    .sort(
      (a, b) =>
        (b.meta?.remoteVersion ?? 0) - (a.meta?.remoteVersion ?? 0) ||
        (b.meta?.createdAt ?? 0) - (a.meta?.createdAt ?? 0) ||
        a.index - b.index,
    );
}
export function versionTime(at?: number) {
  if (!at || !timestamp(at)) return "时间未知";
  const date = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join(
      "/",
    ) +
    " " +
    [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(":")
  );
}
const names: Record<string, string> = {
  local: "本地快照",
  manual: "人工保存",
  restore: "历史恢复前快照",
  workflow_candidate: "AI候选",
  workflow_rewrite: "重写前候选",
  admin_edit: "管理端编辑",
  auto_wipe_guard: "清空保护快照",
};
export function versionSource(meta?: VersionMeta | null) {
  const source = meta?.source;
  return source && Object.hasOwn(names, source) ? names[source] : "本地快照";
}
