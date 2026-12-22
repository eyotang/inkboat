const symbols: Record<string, string> = {
  amp: "&",
  apos: "'",
  quot: '"',
  lt: "<",
  gt: ">",
  nbsp: " ",
  hellip: "…",
  middot: "·",
};
export function rankText(raw: string) {
  return raw
    .replace(
      /&(#x[a-f\d]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,
      (token, key: string) => {
        if (!key.startsWith("#")) return symbols[key] ?? token;
        const n = Number.parseInt(
          key.slice(key[1].toLowerCase() === "x" ? 2 : 1),
          key[1].toLowerCase() === "x" ? 16 : 10,
        );
        return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
          ? String.fromCodePoint(n)
          : "";
      },
    )
    .replace(/\s+/g, " ")
    .trim();
}

export const voidElements = new Set([
  "img",
  "input",
  "meta",
  "link",
  "br",
  "hr",
  "source",
  "area",
  "base",
  "col",
  "embed",
  "param",
  "track",
  "wbr",
]);
export function attribute(
  attrs: string,
  name:
    | "id"
    | "class"
    | "href"
    | "data-bid"
    | "src"
    | "data-src"
    | "data-original",
) {
  const value = new RegExp(
    "(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))",
    "i",
  ).exec(attrs);
  return value?.[1] ?? value?.[2] ?? value?.[3] ?? "";
}

// Read only text and known attributes from public list markup. Never
// execute scripts, follow links or load resources referenced by a file.
export function rankTokens(html: string) {
  if (html.length > 4 * 1024 * 1024) throw Error("榜单页面过大");
  const tokens = /<(\/)?([a-z][\w-]*)([^<>]*)>|([^<]+)/gi;
  const clean = html.replace(
    /<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    "",
  );
  return clean.matchAll(tokens);
}
