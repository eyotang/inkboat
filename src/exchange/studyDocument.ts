// Adapted from the reference implementation 819f83e, writing-service/document-text.ts (AGPL-3.0-only).
import { tidy } from "../core/referenceText.ts";
const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: "　",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};
export const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1].toLowerCase() === "x"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0
        ? String.fromCodePoint(code)
        : whole;
    }
    return Object.hasOwn(ENTITIES, body.toLowerCase())
      ? ENTITIES[body.toLowerCase()]
      : whole;
  });
export function htmlToText(html: string) {
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html;
  return tidy(
    decodeEntities(
      body
        .replace(/<(script|style|head|title)[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<br\s*\/?>/gi, "\n")
        // 块级标签：结束处换行，开始处不加，段落之间就是单个换行，和 TXT 小说一样
        .replace(
          /<\/(p|div|h[1-6]|li|tr|blockquote|section|article|dd|dt|pre|figure|figcaption|table)\s*>/gi,
          "\n",
        )
        .replace(/<[^>]+>/g, ""),
    ),
  );
}
/** Word 正文：每个 w:p 是一段，段内的 w:t 拼起来；w:br 换行，w:tab 当空格。 */
export function docxToText(xml: string) {
  const paragraphs: string[] = [];
  const pattern = /<w:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:p>)/g;
  for (let match = pattern.exec(xml); match; match = pattern.exec(xml)) {
    const inner = match[1] || "";
    const text = inner
      .replace(/<w:tab\s*\/>/g, " ")
      .replace(/<w:(?:br|cr)\s*\/>/g, "\n")
      .replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, "")
      .replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g, "$1\u0000")
      .split("\u0000")
      .map((part) => part.replace(/<[^>]+>/g, ""))
      .join("");
    paragraphs.push(decodeEntities(text));
  }
  return tidy(paragraphs.join("\n"));
}
