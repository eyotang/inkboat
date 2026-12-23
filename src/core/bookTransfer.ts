import { chapterWords, countWords } from "./wordCount.ts";
import { book, chapter, volumeOrder, type Library } from "./library.ts";
import { profileDefaults } from "./bookProfile.ts";
import { ordinal } from "./chapterNumber.ts";

export type TransferBook = Library["books"][number];
export type TransferFormat = "TXT" | "JSON";
export type TransferChapter = { index: number; title: string; words: number };
export type TransferVolume = { title: string; chapters: TransferChapter[] };

// The reference implementation 2.1.3 numbers chapters either continuously or starting over per volume.
function heading(line: string, volumeNo: number, chapterNo: number) {
  if (line.length > 60) return;
  const match =
    /^第([零一二三四五六七八九十百千万两\d]+)([卷章节回])([\s:：、.-]*)(.*)$/.exec(
      line,
    );
  if (!match) return;
  const [, digits, kind, separator, tail] = match;
  const volume = kind === "卷";
  if (
    (volume && line.length > 40) ||
    /[。！？!?…]/.test(tail) ||
    (!separator && /[，,、；;：:]/.test(tail))
  )
    return;
  const no = ordinal(digits),
    last = volume ? volumeNo : chapterNo;
  if (no != null && last > 0 && no <= last) return;
  return { volume, no: no ?? last };
}

export function parseBookText(
  filename: string,
  source: string,
  split = true,
  extractHeader = false,
) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.trim()) throw Error("文件中没有正文");
  const result = book(1);
  result.name = filename.replace(/\.txt$/i, "").trim() || "导入作品";
  result.profile = { ...profileDefaults(), tags: [] };
  // Recognize the header emitted by buildLocalTxtExport. An unrelated preface
  // remains chapter text, including when the file starts with a blank line.
  const header = /^书名：([^\n]+)\n(?:简介：([\s\S]*?)\n|\n)\n/.exec(text);
  const hasHeader =
    !!header && !!header[1].trim() && !!text.slice(header[0].length).trim();
  if (extractHeader && header && hasHeader) {
    result.name = header[1].trim();
    result.profile.intro = header[2]?.trim() ?? "";
  }
  const body =
    extractHeader && hasHeader && header ? text.slice(header[0].length) : text;
  result.chapters = [];
  // A preface and an explicit 第一卷 may have the same name. Keep both
  // boundaries during preview even though the editor groups by title.
  const volumes: TransferVolume[] = [];
  let current: TransferVolume | undefined;
  let volume = "第一卷",
    volumeNo = 0,
    chapterNo = 0,
    hasHeading = false;
  let title = "",
    lines: string[] = [];
  function finish() {
    const value = lines.join("\n").trim();
    if (title || value) {
      if (!current) {
        current = { title: volume, chapters: [] };
        volumes.push(current);
      }
      current.chapters.push({
        index: result.chapters.length,
        title: title || "第1章",
        words: countWords(value),
      });
      result.chapters.push({
        ...chapter(1),
        volume,
        title: title || "第1章",
        body: value,
      });
    }
    title = "";
    lines = [];
  }
  if (split)
    for (const raw of body.split("\n")) {
      const line = raw.trim(),
        mark = heading(line, volumeNo, chapterNo);
      if (!mark) {
        lines.push(raw);
        continue;
      }
      finish();
      if (mark.volume) {
        current = undefined;
        volume = line;
        volumeNo = mark.no;
        chapterNo = 0;
      } else {
        hasHeading = true;
        title = line;
        chapterNo = mark.no;
      }
    }
  else lines.push(body);
  finish();
  if (!result.chapters.length) {
    volume = "第一卷";
    lines = [extractHeader && hasHeader ? body : source.replace(/^\uFEFF/, "")];
    finish();
  }
  result.volumeNames = volumes.map((v) => v.title);
  return {
    hasHeader,
    volumes,
    book: result,
    warning: split && !hasHeading ? "未识别到章节标题，已按卷保留正文。" : "",
  };
}

export function bookDirectory(
  item: TransferBook,
  prefs: Parameters<typeof chapterWords>[1] = { wordCountMode: "all" },
): TransferVolume[] {
  const volumes = new Map<string, TransferChapter[]>(
    volumeOrder(item).map((name) => [name, []]),
  );
  item.chapters.forEach((c, index) =>
    volumes.get(c.volume)!.push({
      index,
      title: c.title,
      words: chapterWords(c, prefs),
    }),
  );
  return Array.from(volumes, ([title, chapters]) => ({ title, chapters }));
}

export function selectionCount(
  volumes: TransferVolume[],
  selected: ReadonlySet<number>,
) {
  let words = 0,
    chapters = 0,
    volumeCount = 0;
  for (const volume of volumes) {
    let included = false;
    for (const c of volume.chapters)
      if (selected.has(c.index)) {
        included = true;
        words += c.words;
        chapters++;
      }
    if (included) volumeCount++;
  }
  return { volumes: volumeCount, chapters, words };
}

// An unspecified selection is the book export, including its title page.
// An explicit selection is the chapter export, with only populated volumes.
export function exportBookText(
  item: TransferBook,
  selected?: ReadonlySet<number>,
) {
  const lines = selected
    ? []
    : [
        "书名：" + item.name,
        item.profile?.intro ? "简介：" + item.profile.intro : "",
        "",
      ];
  let total = 0;
  for (const volume of bookDirectory(item)) {
    const rows = volume.chapters.filter(
      (c) => !selected || selected.has(c.index),
    );
    if (!rows.length && selected) continue;
    lines.push(volume.title, "");
    for (const row of rows) {
      lines.push(row.title, "", item.chapters[row.index].body, "");
      total++;
    }
  }
  if (!total && selected) throw Error("请选择要导出的章节");
  return lines.join("\n");
}

export function exportFilename(
  name: string,
  format: TransferFormat,
  now: Date,
  merge = false,
) {
  const base =
    Array.from(
      name
        .trim()
        .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_")
        .replace(/^\.+/, ""),
    )
      .slice(0, 40)
      .join("") || "book";
  const pad = (n: number) => String(n).padStart(2, "0");
  const date =
    String(now.getFullYear()) + pad(now.getMonth() + 1) + pad(now.getDate());
  return (
    base + "-" + date + (merge ? "-章节合并" : "") + "." + format.toLowerCase()
  );
}

export function bookDrop(uris: string[], links: string[]) {
  const uri = uris[0] ?? "";
  if (
    uris.length !== 1 ||
    links.length ||
    !/^file:\/\/\//i.test(uri) ||
    /[?#]|%2f|%5c/i.test(uri)
  )
    throw Error();
  const path = decodeURIComponent(uri.slice(7));
  if (
    !/\.(txt|json)$/i.test(path) ||
    /[\r\n\0\\]/.test(path) ||
    path.startsWith("//") ||
    path.split("/").some((part) => part === "." || part === "..")
  )
    throw Error();
  return path;
}
