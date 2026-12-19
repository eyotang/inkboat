import { unpackFiles } from "./archive.ts";
import { breakdown } from "../core/studio.ts";

function text(bytes: Uint8Array) {
  if (!bytes || bytes.length > 32 * 1024 * 1024) throw Error("文件异常");
  const value = new TextDecoder().decode(bytes);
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
function attr(tag: string, key: string) {
  const match = tag.match(new RegExp("\\s" + key + "\\s*=\\s*([\"'])(.*?)\\1"));
  if (!match) throw Error("缺少文件引用");
  return decode(match[2]);
}
function word(xml: string) {
  if (!xml.includes("</w:body>")) throw Error("Word 正文缺失");
  const paragraphs = [];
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
    text(files["META-INF/container.xml"]).match(/<rootfile\b[^>]*>/)?.[0] ?? "",
    "full-path",
  );
  const opf = text(files[root]),
    dir = root.slice(0, root.lastIndexOf("/") + 1);
  const manifest = new Map<string, string>();
  for (const [tag] of opf.matchAll(/<item\b[^>]*>/g)) {
    const id = attr(tag, "id");
    if (manifest.has(id)) throw Error("重复文档");
    manifest.set(id, attr(tag, "href"));
  }
  const sections = [],
    seen = new Set<string>();
  for (const [tag] of opf.matchAll(/<itemref\b[^>]*>/g)) {
    if (/\slinear=["']no["']/.test(tag)) continue;
    const href = manifest.get(attr(tag, "idref"));
    if (!href) throw Error("缺少章节");
    const path = dir + decodeURIComponent(href.split("#")[0]);
    if (seen.has(path)) throw Error("重复章节");
    seen.add(path);
    const body = text(files[path]).match(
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
  let body = "";
  if (ext === "docx" || ext === "epub") {
    const files = unpackFiles(bytes);
    body =
      ext === "docx" ? word(text(files["word/document.xml"])) : epub(files);
  } else body = text(bytes);
  return breakdown(name.slice(0, -ext.length) + "txt", body);
}
