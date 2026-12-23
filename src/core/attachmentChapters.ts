// Adapted from the reference implementation 2.1.3 writing-service/reference-book.ts (AGPL-3.0).
import { book, chapter } from "./library.ts";
import {
  validateAttachment,
  type AttachmentRecord,
  type AttachmentView,
  type HeadingStyle,
} from "./attachments.ts";

function heading(line: string, style: HeadingStyle) {
  const text = line.trim();
  if (!text) return;
  if (style === "numbered")
    return /^\d+[.、．\s]+\S.{0,48}$/.test(text) ? { title: text } : undefined;
  if (style === "markdown") {
    const md = /^#{1,6}\s+(.{1,50})$/.exec(text);
    if (md) return { title: md[1] };
    return;
  }
  if (text.length > 50) return;
  const name = text.replace(/^(?:正文卷?|VIP\s*章节)\s*/i, "");
  const numbered =
    /^(?:第\s*[零〇一二三四五六七八九十百千万两\d０-９]+\s*[章节回话]|chapter\s+(?:\d+|[ivxlcdm]+)\b)(.*)$/i.exec(
      name,
    );
  const special =
    text.length <= 30 &&
    /^(?:序章|序言|序幕|楔子|引子|引言|前言|尾声|后记|终章|大结局|番外|外传|完本感言)(.*)$/.exec(
      name,
    );
  const volume =
    text.length <= 40 &&
    /^(?:第\s*[零〇一二三四五六七八九十百千万两\d０-９]+\s*[卷部篇]|卷\s*[零〇一二三四五六七八九十百千万两\d０-９]+)(.*)$/.exec(
      name,
    );
  const match = numbered || special || volume;
  if (!match) return;
  const rest = match[1],
    separated = !rest || /^[\s:：、.．—·（(【\[-]/.test(rest);
  if (rest.includes("。") || (!separated && /[！？!?…，,；;]/.test(rest)))
    return;
  if (!numbered && !separated && !/^[\d０-９一二三四五六七八九十]/.test(rest))
    return;
  return { title: name, volume: !!volume };
}
function count(text: string) {
  return text.replace(/\s+/g, "").length;
}
function fallback(text: string) {
  const pieces: string[] = [];
  let size = 0,
    start = 0;
  for (const m of text.matchAll(/[^\n]*(?:\n|$)/g)) {
    const length = count(m[0]);
    if (size && size + length > 5000) {
      pieces.push(text.slice(start, m.index).trim());
      start = m.index;
      size = 0;
    }
    if (length <= 5000) {
      size += length;
      continue;
    }
    const end = m.index + m[0].length;
    while (end - start > 5000) {
      const sample = text.slice(start, start + 5000);
      const last = Math.max(
        ...["。", "！", "？", "”"].map((x) => sample.lastIndexOf(x)),
      );
      let cut = start + (last > 2500 ? last + 1 : 5000);
      if (/[\ud800-\udbff]/.test(text[cut - 1])) cut--;
      pieces.push(text.slice(start, cut).trim());
      start = cut;
    }
    size = count(text.slice(start, end));
  }
  if (text.slice(start).trim()) pieces.push(text.slice(start).trim());
  return pieces.filter(Boolean);
}
export function parseAttachment(file: AttachmentRecord) {
  validateAttachment(file);
  const text = file.text.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  const title =
    file.filename
      .replace(/\.[^.]+$/, "")
      .replace(/^《(.+)》/, "$1")
      .replace(
        /[（(【[](?:全本|完本|校对版|精校版|全集|完结|txt)[^）)】\]]*[）)】\]]/gi,
        "",
      )
      .trim() || "参考书";
  const result = book(1);
  result.name = title;
  result.chapters = [];
  const notes: string[] = [];
  let marked = 0,
    empty = 0,
    short = 0,
    chars = 0,
    volume = "第一卷",
    start = 0,
    previous = "";
  function add(title: string, body: string) {
    if (result.chapters.length >= 50000) throw Error("附件目录超过 50000 章");
    const n = count(body);
    chars += n;
    if (n < 200) short++;
    result.chapters.push({
      ...chapter(result.chapters.length + 1),
      title,
      body,
      volume,
    });
  }
  function finish(end: number, next: string) {
    const body = text.slice(start, end).trim();
    if (previous) {
      if (body) add(previous, body);
      else if (previous !== next) empty++;
    } else if (count(body) > 1500) {
      notes.push("首个标题前有较长正文，已单列为开篇");
      add("开篇", body);
    }
  }
  for (const line of text.matchAll(/^[^\n]{1,128}$/gm)) {
    const row = heading(line[0], file.headingStyle);
    if (!row) continue;
    finish(line.index, row.title);
    start = line.index + line[0].length;
    if (row.volume) {
      volume = row.title;
      previous = "";
    } else {
      previous = row.title;
      marked++;
    }
  }
  if (marked) {
    finish(text.length, "");
    if (empty) notes.push("跳过了 " + empty + " 个没有正文的标题");
    if (short > result.chapters.length / 3)
      notes.push("有 " + short + " 章不到 200 字，请核对分章");
  } else {
    result.chapters = [];
    chars = 0;
    notes.length = 0;
    fallback(text).forEach((part, i) => add("第 " + (i + 1) + " 段", part));
    notes.push("未识别到章节标题，按约 5000 字分段");
  }
  if (!result.chapters.length) throw Error("未找到正文，请核对文档或分章方式");
  const view: AttachmentView = {
    id: file.id,
    filename: file.filename,
    title,
    headingStyle: file.headingStyle,
    chapterCount: result.chapters.length,
    revision: file.revision,
    status: "ready",
    notes,
  };
  return { book: result, view, chars };
}
