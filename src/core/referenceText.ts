// Adapted from the reference implementation 819f83e, writing-service/{document-text,reference-book}.ts.
// AGPL-3.0-only, see LICENSE. Keep this projection separate from the editable source.
export const tidy = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^[ \t]+/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
export function markdownToText(markdown: string) {
  return tidy(
    markdown
      .replace(/\r\n?/g, "\n")
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "")
      .replace(/^[ \t]{0,3}(?:[-*_][ \t]*){3,}$/gm, "")
      .replace(/^[ \t]{0,3}>[ \t]?/gm, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
      .replace(/`([^`\n]+)`/g, "$1"),
  );
}
const SPLIT_ABOVE = 30_000;
const SPLIT_SIZE = 20_000;
const SEGMENT_SIZE = 5_000;


// PDF text layers can encode 一 as Kangxi radical U+2F00. Match in place only.
const NUM = "[⼀零〇一二三四五六七八九十百千万两\\d０-９]+";
const PREFIX = "(?:正文卷\\s*|正文\\s*|VIP\\s*章节\\s*)?";
const chapterPattern = new RegExp(
  `^${PREFIX}第\\s*(${NUM})\\s*[章节回话](.*)$`,
  "i",
);
const volumePattern = new RegExp(
  `^${PREFIX}(?:第\\s*${NUM}\\s*[卷部篇]|卷\\s*${NUM})(.*)$`,
  "i",
);
const specialPattern =
  /^(?:正文\s*)?(序章|序言|序幕|楔子|引子|引言|前言|尾声|后记|终章|大结局|番外|外传|完本感言)(.*)$/;
const englishPattern = /^chapter\s+(\d+|[ivxlcdm]+)\b(.*)$/i;
const prefixPattern = /^(?:正文卷|正文|VIP\s*章节)\s*/i;

const countChars = (text: string) => text.replace(/\s+/g, "").length;

/** 标题后面的部分像正文就不是标题：带句末标点，或没有分隔就接逗号 */
const restLooksLikeProse = (rest: string) => {
  if (/[。]/.test(rest)) return true;
  if (!/^[\s:：、.．\-—·（(【[]/.test(rest) && /[！？!?…]/.test(rest))
    return true;
  return !/^[\s:：、.．\-—·（(【[]/.test(rest) && /[，,；;]/.test(rest);
};
/** 没有序号的标题（卷一、楔子、番外）后面要么为空，要么先接分隔、空格或序号，免得“前言不搭后语”被当成标题 */
const restIsSeparated = (rest: string) =>
  /^(?:$|[\s:：、.．\-—·（(【[\d０-９一二三四五六七八九十])/.test(rest);

type Heading = { kind: "chapter" | "volume"; title: string };

export const detectHeading = (rawLine: string): Heading | null => {
  const line = rawLine.trim();
  if (!line || line.length > 50) return null;
  const volume = line.match(volumePattern);
  if (
    volume &&
    line.length <= 40 &&
    restIsSeparated(volume[1] || "") &&
    !restLooksLikeProse(volume[1] || "")
  )
    return { kind: "volume", title: line };
  const chapter = line.match(chapterPattern);
  if (chapter && !restLooksLikeProse(chapter[2] || ""))
    return { kind: "chapter", title: line.replace(prefixPattern, "") };
  const special = line.match(specialPattern);
  if (
    special &&
    line.length <= 30 &&
    restIsSeparated(special[2] || "") &&
    !restLooksLikeProse(special[2] || "")
  )
    return { kind: "chapter", title: line.replace(prefixPattern, "") };
  const english = line.match(englishPattern);
  if (english && !restLooksLikeProse(english[2] || ""))
    return { kind: "chapter", title: line };
  return null;
};

/** 没有换行的超长段落（整本书挤在一行的 TXT）按句末标点切开，找不到标点就硬切 */
const splitLongParagraph = (paragraph: string, size: number): string[] => {
  if (countChars(paragraph) <= size) return [paragraph];
  const pieces: string[] = [];
  let rest = paragraph;
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const cut = Math.max(
      window.lastIndexOf("。"),
      window.lastIndexOf("！"),
      window.lastIndexOf("？"),
      window.lastIndexOf("”"),
    );
    let end = cut > size / 2 ? cut + 1 : size;
    if (
      /[\uD800-\uDBFF]/.test(rest[end - 1]) &&
      /[\uDC00-\uDFFF]/.test(rest[end])
    )
      end--;
    pieces.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  if (rest.trim()) pieces.push(rest);
  return pieces;
};

// Slice the reviewed source itself. A page/line break belongs to the source,
// whereas a hard cut inside a paragraph contributes no character.
function scanSegments(text: string, size: number) {
  const parts: string[] = [];
  let start = 0, used = 0, offset = 0;
  for (const line of text.split("\n")) {
    if (used && used + countChars(line) > size) {
      parts.push(text.slice(start, offset));
      start = offset;
      used = 0;
    }
    // Bound each slice by the remaining UTF-16 budget. Skip whitespace only
    // when locating the next split, retaining all original bytes in the parts.
    const nextInk = /\S/g;
    let at = 0;
    while (at < line.length) {
      let end = Math.min(line.length, at + size - used);
      if (end > at && end < line.length &&
          line.charCodeAt(end - 1) >= 0xd800 && line.charCodeAt(end - 1) <= 0xdbff &&
          line.charCodeAt(end) >= 0xdc00 && line.charCodeAt(end) <= 0xdfff) end--;
      if (end === at) {
        nextInk.lastIndex = at;
        const ink = nextInk.exec(line);
        if (!ink) break;
        at = ink.index;
        parts.push(text.slice(start, offset + at));
        start = offset + at;
        used = 0;
      } else {
        used += countChars(line.slice(at, end));
        at = end;
      }
    }
    offset += line.length;
    offset++; // original LF, if present
  }
  if (used) parts.push(text.slice(start));
  return parts;
}

/** 在段落边界把一大段文字切成不超过 size 字的几块 */
const splitByParagraphs = (text: string, size: number, preserve = false): string[] => {
  if (preserve) return scanSegments(text, size);
  const parts: string[] = [];
  let current: string[] = [];
  let length = 0;
  for (const paragraph of text
    .split("\n")
    .flatMap((line) => splitLongParagraph(line, size))) {
    const chars = countChars(paragraph);
    if (length > 0 && length + chars > size) {
      parts.push(current.join("\n").trim());
      current = [];
      length = 0;
    }
    current.push(paragraph);
    length += chars;
  }
  if (current.join("").trim()) parts.push(current.join("\n").trim());
  return parts;
};

// Keep the volume label for navigation, outside the chapter text and hash.
export function referenceSections(raw: string, preserve = false) {
  const parser = parseSections(raw, undefined, preserve);
  let next = parser.next();
  while (!next.done) next = parser.next();
  return next.value;
}
export function* parseSections(raw: string, warnings?: string[], preserve = false) {
  const content = (value: string) => preserve && value.trim() ? value : value.trim();
  const text = raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\uFEFF/, "");
  type Part = { title: string; volume: string; text: string };
  const pieces: Part[] = [];
  let title = "",
    volume = "第一卷",
    current: string[] = [],
    preface: string[] = [],
    headed = false;
  let splits = 0,
    empty = 0,
    priorEmpty = "",
    lineNo = 0;
  function split(label: string, body: string, group: string) {
    if (!body) {
      priorEmpty = label;
      return [];
    }
    const long = countChars(body) > SPLIT_ABOVE;
    if (long) splits++;
    const parts = long ? splitByParagraphs(body, SPLIT_SIZE, preserve) : [body];
    return parts.map((part, i) => ({
      title: label + (i ? "（续" + i + "）" : ""),
      volume: group,
      text: part,
    }));
  }
  for (const line of text.split("\n")) {
    if (++lineNo % 1024 === 0) yield "识别章节 · " + lineNo + " 行";
    const h = detectHeading(line);
    if (!h) {
      (title ? current : preface).push(line);
      continue;
    }
    // Flush unheaded text where it occurred, including between volumes.
    if (!title && preface.length) {
      const opening = content(preface.join("\n"));
      if (opening) {
        pieces.push(...split("开篇", opening, volume));
        warnings?.push("章节标题前的正文已保留为“开篇”");
      }
      preface = [];
    }
    if (title) pieces.push(...split(title, content(current.join("\n")), volume));
    current = [];
    if (h.kind === "volume") {
      volume = h.title;
      title = "";
    } else {
      if (priorEmpty && priorEmpty !== h.title) empty++;
      priorEmpty = "";
      title = h.title;
      headed = true;
    }
  }
  if (title) pieces.push(...split(title, content(current.join("\n")), volume));
  if (!headed) {
    const segments = splitByParagraphs(content(text), SEGMENT_SIZE, preserve).map(
      (part, i) => ({
        title: "第 " + (i + 1) + " 段",
        volume: "第一卷",
        text: part,
      }),
    );
    if (segments.length > 1)
      warnings?.push(
        "没有识别到章节标题，已按约 " +
          SEGMENT_SIZE +
          " 字一段分成 " +
          segments.length +
          " 段",
      );
    return segments;
  }
  if (priorEmpty) empty++;
  if (warnings) {
    if (empty)
      warnings.push("跳过了 " + empty + " 个没有正文的标题（目录页或空章）");
    if (splits) warnings.push(splits + " 章超过 3 万字，已按段落拆成几部分");
    const short = pieces.filter((c) => countChars(c.text) < 200).length;
    if (short > pieces.length / 3)
      warnings.push("有 " + short + " 章不到 200 字，请确认分章是否正确");
  }
  return pieces;
}

export function referenceContent(raw: string) {
  return referenceSections(raw)
    .map((c) => (c.title + c.text).replace(/\s/g, ""))
    .join("");
}
