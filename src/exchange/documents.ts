import { checkPdfBody, StudyDocumentError } from "../core/studyScan.ts";
import { book, chapter } from "../core/library.ts";
import { markdownToText, referenceSections } from "../core/referenceText.ts";
import {
  studyRevision,
  storedContent,
  type StudyDigest,
} from "../core/studyFingerprint.ts";
import { htmlToText, docxToText } from "./studyDocument.ts";
import { decodeBookBytes } from "./bookEncoding.ts";
import { unpackFiles } from "./archive.ts";
import { breakdown } from "../core/studio.ts";

export const documentLimit = 50 * 1024 * 1024;
export const documentLimitTip = "文件超过 50 MB，请拆成较小文件再试";
function text(bytes: Uint8Array, limit = 32 * 1024 * 1024) {
  if (!bytes || bytes.length > limit) throw Error("文件异常");
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  const value = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (/[\u0000\uFFFD]/u.test(value)) throw Error("编码不支持");
  return value;
}
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decode(value: string) {
  return value.replace(
    /&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-fA-F]+);/g,
    (_, k: string) =>
      entities[k] ??
      String.fromCodePoint(
        k.startsWith("#x") ? parseInt(k.slice(2), 16) : Number(k.slice(1)),
      ),
  );
}
function markup(bytes: Uint8Array) {
  const clean = text(bytes).replace(/<!--[\s\S]*?-->/g, "");
  if (clean.includes("<!--") || clean.includes("<!ENTITY"))
    throw Error("不支持的文档声明");
  return clean;
}
function relativePath(href: string, base = "") {
  const path = decodeURIComponent(href.split("#")[0]);
  const segments = path.split("/");
  const parts = base.split("/").filter(Boolean);
  for (const part of segments) {
    if (!part || /[\\:\x00-\x1f]/.test(part)) throw Error("非法文档路径");
    if (part === "..") {
      if (!parts.pop()) throw Error("非法文档路径");
    } else if (part !== ".") parts.push(part);
  }
  const normalized = parts.join("/");
  if (!normalized) throw Error("空文档路径");
  return normalized;
}
function attr(tag: string, key: string, optional = false) {
  const match = tag.match(
    new RegExp("\\s" + key + "\\s*=\\s*([\"'])(.*?)\\1", "i"),
  );
  if (!match && optional) return "";
  if (!match) throw Error("缺少文件引用");
  return decode(match[2]);
}
function word(xml: string) {
  const paragraphs = [];
  xml = xml.replace(/<w:p(?:\s[^>]*?)?\s*\/>/g, "<w:p></w:p>");
  for (const [p] of xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    let line = "";
    for (const [tag, content] of p.matchAll(
      /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(?:br|cr|tab)\b[^>]*\/>/g,
    )) {
      line +=
        content !== undefined
          ? decode(content)
          : tag.startsWith("<w:tab")
            ? "\t"
            : "\n";
    }
    paragraphs.push(line);
  }
  return paragraphs.join("\n");
}
function epub(files: Record<string, Uint8Array>, study: boolean) {
  const root = attr(
    markup(files["META-INF/container.xml"]).match(/<rootfile\b[^>]*>/i)?.[0] ??
      "",
    "full-path",
  );
  const opf = markup(files[root]),
    dir = root.slice(0, root.lastIndexOf("/") + 1);
  const manifest = new Map<string, { href: string; type: string }>();
  for (const [tag] of opf.matchAll(/<item\b[^>]*>/gi)) {
    const id = attr(tag, "id");
    if (manifest.has(id)) throw Error("重复文档");
    manifest.set(id, {
      href: attr(tag, "href"),
      type: attr(tag, "media-type", true),
    });
  }
  const spine = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/i)?.[1];
  if (!study && !spine) throw Error("缺少书脊");
  const ids = [];
  for (const [tag] of (spine ?? "").matchAll(/<itemref\b[^>]*>/gi)) {
    if (!study && /\slinear\s*=\s*(["'])no\1/.test(tag)) continue;
    const id = attr(tag, "idref", study);
    if (id) ids.push(id);
  }
  const sections = [],
    seen = new Set<string>();
  for (const id of study && !ids.length ? manifest.keys() : ids) {
    const item = manifest.get(id);
    if (!item && study) continue;
    if (!item) throw Error("缺少章节");
    if (study && item.type && !/html|xml/i.test(item.type)) continue;
    const path = study
      ? relativePath(item.href, dir)
      : dir + relativePath(item.href);
    if (seen.has(path)) throw Error("重复章节");
    seen.add(path);
    if (study) {
      if (!Object.hasOwn(files, path)) continue;
      const section = htmlToText(markup(files[path]));
      if (section) sections.push(section);
      continue;
    }
    const body = markup(files[path]).match(
      /<body\b[^>]*>([\s\S]*?)<\/body>/i,
    )?.[1];
    if (body === undefined) throw Error("章节无正文");
    const plain = body;
    sections.push(
      decode(
        plain
          .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
          .replace(/<!--[^]*?-->/g, "")
          .replace(/<br\b[^>]*>|<\/(?:p|h[1-6]|div|li)>/gi, "\n")
          .replace(/<[^>]*>/g, ""),
      ).trim(),
    );
  }
  if (study && !sections.length) throw Error("EPUB 里没有读到正文");
  return sections.join(study ? "\n\n" : "\n");
}
export function documentText(
  name: string,
  bytes: Uint8Array,
  limit = documentLimit,
  mode: "writing" | "study" = "writing",
) {
  const ext = name.match(/\.(txt|md|markdown|docx|epub)$/i)?.[1]?.toLowerCase();
  if (!ext) throw Error("文件格式不支持");
  if (bytes.length > limit) throw Error(documentLimitTip);
  let body = "";
  if (ext === "docx" || ext === "epub") {
    const files = unpackFiles(bytes);
    if (ext === "docx") {
      const xml = markup(files["word/document.xml"]);
      if (!xml.includes("</w:body>")) throw Error("Word 正文缺失");
      body = mode === "study" ? docxToText(xml) : word(xml);
    } else body = epub(files, mode === "study");
  } else body = decodeBookBytes(bytes, true);
  return body;
}
export function readDocument(
  name: string,
  bytes: Uint8Array,
  mode: "writing" | "study" = "writing",
) {
  const body = documentText(name, bytes, documentLimit, mode);
  const ext = name.substring(name.lastIndexOf(".") + 1).toLowerCase();
  return breakdown(name.slice(0, -ext.length) + "txt", body, ext);
}

// Desktop reference imports store paragraph text, independently of editor attachments.
// Title rules from the reference implementation 819f83e, writing-service/reference-book.ts (AGPL-3.0-only).
const bookTitle = (filename: string) =>
  filename
    .replace(/\.[^.]+$/, "")
    .replace(/^《(.+)》/, "$1")
    .replace(
      /[（(【[](?:全本|完本|校对版|精校版|全集|完结|txt)[^）)】\]]*[）)】\]]/gi,
      "",
    )
    .trim() || "参考书";

export { StudyDocumentError };
export function readStudyDocument(
  name: string,
  bytes: Uint8Array,
  hash: StudyDigest,
) {
  if (!bytes.length) throw new StudyDocumentError("文件是空的");
  const raw = documentText(name, bytes, documentLimit, "study");
  const text = /\.(md|markdown)$/i.test(name) ? markdownToText(raw) : raw;
  if (!text.trim() && /\.docx$/i.test(name))
    throw new StudyDocumentError("Word 文档没有可读正文，若为扫描页请另存 PDF 后识别");
  return readStudyText(name,text,hash);
}
export function readStudyText(name:string,text:string,hash:StudyDigest, mode: "scan" | "document" = "document") {
  if (!text.trim()) throw new StudyDocumentError("文件是空的");
  if (mode === "scan" && /\.pdf$/i.test(name)) checkPdfBody(text);
  const sections = referenceSections(text, mode === "scan");
  if (!sections.length || sections.length > 20000)
    throw new StudyDocumentError("章节数量无效，请检查目录和正文");
  const value = book(1);
  value.name = bookTitle(name);
  value.chapters = sections.map((section, i) => {
    if (
      section.text.length > 120000 &&
      (section.text.length > 240000 || Array.from(section.text).length > 120000)
    )
      throw new StudyDocumentError("章节过长，请重新分章");
    const body = mode === "scan" ? section.text : section.text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
    return {
      ...chapter(i + 1),
      title: section.title,
      volume: section.volume,
      body,
    };
  });
  const fingerprint = {
    revision: studyRevision(value, hash),
    sourceHash: hash(text),
    normalizedHashV2: hash(storedContent(value)),
  };
  return { value, fingerprint };
}
