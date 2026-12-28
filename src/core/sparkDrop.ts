export const dropTip =
  "未将路径保存为文字。请用「灵感素材」的添加图片、添加语音或导入灵感包选择文件。";
export type SparkDrop = { uris: string[]; links: string[] };

// Some native text fields receive the file name as inserted text instead of
// passing the file event to their parent. Never turn it into a note or read it.
export function isPathInsertion(before: string, after: string) {
  if (before === after) return false;
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  let stop = after.length,
    end = before.length;
  while (end > start && after[stop - 1] === before[end - 1]) {
    stop--;
    end--;
  }
  const path = (pasted: string) =>
    /^(?:file:\/\/|\/|[a-z]:[\\/]|~\/)[^\n]+\.(?:png|jpe?g|webp|gif|heic|mp3|wav|m4a|ogg|flac|inknote|txt|md|pdf|docx?)(?:\s|$)/i.test(
      pasted,
    );
  const inserted = after.slice(start, stop).trim();
  return /^file:\/\/./i.test(inserted) || path(inserted) || path(after.trim());
}
export function noteInput(
  before: string,
  after: string,
  change: (value: string) => void,
  warn: (message: string) => void,
) {
  if (!isPathInsertion(before, after)) return change(after);
  // GTK can deliver an absolute path one character at a time. In that case
  // discard its previously accepted prefix as well, before any blur-save.
  if (
    after.length === before.length + 1 &&
    after.startsWith(before) &&
    isPathInsertion("", after)
  )
    change("");
  warn(dropTip);
}
export function sparkDrop(e: SparkDrop) {
  const uri = e.uris[0] ?? "";
  if (
    e.uris.length !== 1 ||
    e.links.length ||
    !/^file:\/\/\//i.test(uri) ||
    /[?#]|%2f|%5c/i.test(uri)
  )
    throw Error();
  const path = decodeURIComponent(uri.slice(7));
  if (
    /[\0\r\n\\]/.test(path) ||
    path.startsWith("//") ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    throw Error();
  const kind = /\.(png|jpe?g|webp)$/i.test(path)
    ? "图片"
    : /\.(mp3|wav)$/i.test(path)
      ? "语音"
      : /\.inknote$/i.test(path)
        ? "灵感包"
        : null;
  if (!kind) throw Error();
  return { path, kind } as const;
}
