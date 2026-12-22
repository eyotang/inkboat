import type { Card } from "./cards.ts";
import {elements,textOnly,referenceProjection} from "./referenceTreeHtml.ts";
import { worldTypes } from "./world.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { promptMessages, resolvePrompt } from "./prompts/resolve.ts";

const html =
  /<(?:p|h[1-6]|div|br|span|strong|b|i|s|em|u|a|blockquote|ul|ol|li|img|table|pre|hr|figure)(?=\s|\/?>)/i;
export function isRichReference(c: Card) {
  return !c.material?.plainHtml && html.test(c.content);
}
const named: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  apos: "'",
  quot: '"',
  nbsp: " ",
};
export function referencePlain(text: string) {
  if (!html.test(text)) return text;
  if (/<(?:img|table|figure|hr|pre|blockquote|ul|ol|script|style)\b/i.test(text)) {
    try {
      return textOnly(elements(text)).replace(/\u00a0/g, " ");
    } catch {
      // Fall through to plain extraction for incomplete legacy fragments.
    }
  }
  return text
    .replace(
      /<!--[^]*?-->|<(script|style|template)\b[^>]*>[^]*?<\/\1\s*>/gi,
      "",
    )
    .replace(/<br\s*\/?>(?=\s*<\/p>)/gi, "")
    .replace(/<\/(?:p|li|div|h[1-6]|tr)>\s*|<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^<>]*>/gi, "")
    .replace(/\n$/, "")
    .replace(
      /&(#x[a-f\d]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,
      (token: string, key: string) => {
        if (!key.startsWith("#"))
          return Object.hasOwn(named, key) ? named[key] : token;
        const n = Number(key.slice(1).replace(/^x/i, "0x"));
        return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
          ? String.fromCodePoint(n)
          : token;
      },
    );
}
export function referenceText(c: Card) {
  return c.material?.plainHtml ? c.content : referencePlain(c.content);
}
export function referencePrompt(c: Card, edits: PromptEdits) {
  const scene = "reference-polish";
  const system = resolvePrompt(edits, scene, "richTextSystem");
  const task = resolvePrompt(edits, scene, c.kind === "大纲" ? "outlineTask" : "settingTask", {
    名称说明:
      "（「" +
      (c.title || "未命名设定") +
      "」，类别：" +
      worldTypes[c.world?.type ?? 5] +
      "）",
  });
  const safe = referenceProjection(c.content);
  const user = "【原文】\n" + (safe === c.content ? referenceText(c) : safe) + "\n【任务】" + task.text;
  return {
    text: system.text + "\n" + user,
    messages: promptMessages(system, user, task),
    temperature: task.temperature,
  };
}

// WangEditor stores each paragraph separately. Keep paragraph attributes,
// emphasis and untouched HTML in their original form. Complex elements are
// edited as nodes in referenceTreeRich, never via a whole-text replacement.
function paragraphs(raw: string) {
  const parts = Array.from(
    raw.matchAll(/(<p(?:\s[^<>]*)?>)([\s\S]*?)(<\/p>)/gi),
  );
  if (!parts.length || parts.map((p) => p[0]).join("") !== raw) return;
  for (const p of parts) {
    if (/^<br\s*\/?>$/i.test(p[2])) continue;
    if (
      /<|\n/.test(
        p[2].replace(
          /<\/?(?:strong|b|i|em|u|s|span|sub|sup|code|del|strike|mark)(?:\s[^<>]*)?>/gi,
          "",
        ),
      )
    )
      return;
  }
  return parts;
}
export function simpleReference(c: Card) {
  return !isRichReference(c) || !!paragraphs(c.content);
}
function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
function paragraphEdit(segment: RegExpMatchArray, value: string) {
  const [raw, start, inside, end] = segment,
    old = referencePlain(raw);
  if (old === value) return raw;
  if (!value || !old) return start + (escapeText(value) || "<br>") + end;
  let prefix = 0,
    suffix = 0;
  while (prefix < old.length && old[prefix] === value[prefix]) prefix++;
  while (
    suffix < Math.min(value.length, old.length) - prefix &&
    old[old.length - 1 - suffix] === value[value.length - 1 - suffix]
  )
    suffix++;
  if (prefix && /[\uD800-\uDBFF]/.test(old[prefix - 1])) prefix--;
  if (suffix && /[\uDC00-\uDFFF]/.test(old[old.length - suffix])) suffix--;
  let pos = 0,
    inserted = false,
    next = "";
  const insert = escapeText(value.slice(prefix, value.length - suffix));
  for (const token of inside.match(
    /<[^<>]*>|&(?:#x[a-f\d]{1,6}|#\d{1,7}|[a-z]{2,8});|[^<&]+|&/gi,
  ) ?? []) {
    if (token.startsWith("<")) {
      next += token;
      continue;
    }
    const text = token.startsWith("&")
      ? referencePlain("<p>" + token + "</p>")
      : token;
    if (!inserted && prefix >= pos && prefix <= pos + text.length) {
      const i = prefix - pos;
      next +=
        (i === text.length ? token : escapeText(text.slice(0, i))) + insert;
      inserted = true;
      if (old.length - suffix < pos + text.length)
        next +=
          i === 0 && prefix === old.length - suffix
            ? token
            : escapeText(text.slice(old.length - suffix - pos));
    } else if (pos + text.length <= prefix || pos >= old.length - suffix)
      next += token;
    else if (pos + text.length > old.length - suffix)
      next += escapeText(text.slice(old.length - suffix - pos));
    pos += text.length;
  }
  return start + next + end;
}
export function editReference(c: Card, text: string) {
  if (!isRichReference(c)) {
    c.content = text;
    (c.material ??= {}).plainHtml = true;
    return true;
  }
  const parts = paragraphs(c.content);
  if (!parts) return false;
  const lines = text.split("\n");
  let i = 0,
    j = 0;
  while (
    i < parts.length &&
    i < lines.length &&
    referencePlain(parts[i][0]) === lines[i]
  )
    i++;
  while (
    j < Math.min(lines.length, parts.length) - i &&
    referencePlain(parts[parts.length - 1 - j][0]) ===
      lines[lines.length - 1 - j]
  )
    j++;
  const next = lines
    .map((line, k) => {
      if (k < i) return parts[k][0];
      if (k >= lines.length - j)
        return parts[k + parts.length - lines.length][0];
      return k < parts.length - j
        ? paragraphEdit(parts[k], line)
        : "<p>" + (escapeText(line) || "<br>") + "</p>";
    })
    .join("");
  if (referencePlain(next) !== text) return false;
  c.content = next;
  return true;
}
