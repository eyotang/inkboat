import { unpackFiles } from "./archive.ts";
import { breakdown } from "../core/studio.ts";

export const documentLimit = 50 * 1024 * 1024;
export const documentLimitTip = "文件超过 50 MB，请拆成较小文件再试";
function text(bytes: Uint8Array, limit = 32 * 1024 * 1024) {
  if (!bytes || bytes.length > limit) throw Error("文件异常");
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" :
    bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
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
function relativePath(href: string) {
  const path = decodeURIComponent(href.split("#")[0]);
  const segments = path.split("/");
  if (segments.some((p) => !p || p === ".." || /[\\:\x00-\x1f]/.test(p)))
    throw Error("非法文档路径");
  const normalized = segments.filter((p) => p !== ".").join("/");
  if (!normalized) throw Error("空文档路径");
  return normalized;
}
function attr(tag: string, key: string) {
  const match = tag.match(new RegExp("\\s" + key + "\\s*=\\s*([\"'])(.*?)\\1"));
  if (!match) throw Error("缺少文件引用");
  return decode(match[2]);
}
function word(xml: string) {
  if (!xml.includes("</w:body>")) throw Error("Word 正文缺失");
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
function epub(files: Record<string, Uint8Array>) {
  const root = attr(
    markup(files["META-INF/container.xml"]).match(/<rootfile\b[^>]*>/)?.[0] ??
      "",
    "full-path",
  );
  const opf = markup(files[root]),
    dir = root.slice(0, root.lastIndexOf("/") + 1);
  const manifest = new Map<string, string>();
  for (const [tag] of opf.matchAll(/<item\b[^>]*>/g)) {
    const id = attr(tag, "id");
    if (manifest.has(id)) throw Error("重复文档");
    manifest.set(id, attr(tag, "href"));
  }
  const spine = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/)?.[1];
  if (!spine) throw Error("缺少书脊");
  const sections = [],
    seen = new Set<string>();
  for (const [tag] of spine.matchAll(/<itemref\b[^>]*>/g)) {
    if (/\slinear\s*=\s*(["'])no\1/.test(tag)) continue;
    const href = manifest.get(attr(tag, "idref"));
    if (!href) throw Error("缺少章节");
    const path = dir + relativePath(href);
    if (seen.has(path)) throw Error("重复章节");
    seen.add(path);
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
  return sections.join("\n");
}
export function readDocument(name: string, bytes: Uint8Array) {
  const ext = name.match(/\.(txt|md|markdown|docx|epub)$/i)?.[1]?.toLowerCase();
  if (!ext) throw Error("文件格式不支持");
  if (bytes.length > documentLimit) throw Error(documentLimitTip);
  let body = "";
  if (ext === "docx" || ext === "epub") {
    const files = unpackFiles(bytes);
    body =
      ext === "docx" ? word(markup(files["word/document.xml"])) : epub(files);
  } else body = text(bytes, documentLimit);
  return breakdown(name.slice(0, -ext.length) + "txt", body, ext);
}
