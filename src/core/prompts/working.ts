import { slotKey, type PromptEdits } from "./catalog.ts";
import { markdown, previewMarkdown, setPrompt } from "./markdown.ts";
import type { PromptFileDef } from "./types.ts";

// Manual import accepts a partial file. Automatic startup adoption must
// validate an entire, named working document, including all temperatures.
export function parseWorking(
  file: PromptFileDef,
  raw: string,
  edits: PromptEdits,
) {
  if (raw.includes("\0") || /\r(?!\n)/.test(raw)) throw Error("文档编码异常");
  const source = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const meta = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*\n/);
  if (
    !meta ||
    meta[1].match(/^id:/gm)?.length !== 1 ||
    meta[1].match(/^base:/gm)?.length !== 1
  )
    throw Error("文件头不完整");
  const keys = meta[1]
    .match(/^base:[ \t]*(.*)$/m)?.[1]
    ?.trim()
    .split(/\s+/)
    .map((v) => v.split("=")[0]);
  if (
    !keys ||
    keys.length !== file.slots.length ||
    file.slots.some((s) => !keys.includes(s.key))
  )
    throw Error("默认版本信息不完整");
  const preview = previewMarkdown(source, edits);
  if (preview.file !== file || preview.count !== file.slots.length)
    throw Error("场景或段落不完整");
  const sections = [...source.matchAll(/^## (.+)$/gm)];
  if (sections.length !== file.slots.length) throw Error("段落标题异常");
  const pieces = sections.map((heading, i) => {
    const part = file.slots.find((s) => s.label === heading[1].trim())!;
    const body = source.slice(
      heading.index! + heading[0].length,
      sections[i + 1]?.index,
    );
    if (
      part.defaultTemperature !== undefined &&
      !/^\n\n?温度[:：][ \t]*(?:\d+(?:\.\d*)?|\.\d+)[ \t]*\n/.test(body)
    )
      throw Error("段首温度缺失或异常");
    return { part, title: heading[0], body };
  });
  return { preview, head: source.slice(0, sections[0].index!), pieces };
}

export function workingValues(file: PromptFileDef, edits: PromptEdits) {
  return JSON.stringify(
    file.slots.map((part) => {
      const v = edits[slotKey(file.id, part.key)];
      return v ? [part.key, v.text, v.temperature, v.base] : [part.key];
    }),
  );
}

export function adoptWorking(
  edits: PromptEdits,
  { preview }: ReturnType<typeof parseWorking>,
) {
  for (const { part, after } of preview.changes)
    setPrompt(edits, preview.file, part, after);
}

export function updateWorking(
  file: PromptFileDef,
  raw: string,
  edits: PromptEdits,
) {
  const doc = parseWorking(file, raw, edits);
  if (!doc.preview.changes.length) return raw;
  const next = parseWorking(file, markdown(file, edits), edits);
  // Preserve comments, section order, whitespace in untouched parts,
  // UTF-8 BOM and line endings instead of regenerating a user's file.
  const base = next.head.match(/^base:.*$/m)![0];
  let text = doc.head.replace(/^base:.*$/m, base);
  for (const [index, section] of doc.pieces.entries()) {
    const changed = doc.preview.changes.some(
      ({ part }) => part === section.part,
    );
    text += section.title;
    if (!changed) {
      text += section.body;
      continue;
    }
    const pos = next.pieces.findIndex((piece) => piece.part === section.part);
    const body = next.pieces[pos].body;
    text += pos === next.pieces.length - 1 ? body : body.slice(0, -1);
    if (index < doc.pieces.length - 1) text += "\n";
  }
  if (raw.startsWith("\ufeff")) text = "\ufeff" + text;
  if (raw.includes("\r\n")) text = text.replace(/\n/g, "\r\n");
  if (parseWorking(file, text, edits).preview.changes.length)
    throw Error("提示词回写校验失败");
  return text;
}
