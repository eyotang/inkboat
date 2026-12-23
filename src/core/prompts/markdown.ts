// Compatible with the reference implementation 819f83e src/storage/local-prompts.ts (AGPL-3.0).
import {
  checkEdit,
  scenes,
  slotKey,
  type PromptEdit,
  type PromptEdits,
} from "./catalog.ts";
import type { PromptFileDef, PromptSlotDef } from "./types.ts";

export function baseOf(text: string) {
  const source = text.trim();
  let value = 5381;
  for (let i = 0; i < source.length; i++)
    value = (value * 33 + source.charCodeAt(i)) | 0;
  return (value >>> 0).toString(36);
}

export function original(part: PromptSlotDef): PromptEdit {
  return { text: part.defaultText, temperature: part.defaultTemperature };
}

export function sameValue(a: PromptEdit, b: PromptEdit) {
  return a.text === b.text && a.temperature === b.temperature;
}

export function updated(part: PromptSlotDef, value?: PromptEdit) {
  return (
    !!value?.base &&
    value.text !== part.defaultText &&
    value.base !== baseOf(part.defaultText)
  );
}

export function setPrompt(
  edits: PromptEdits,
  file: PromptFileDef,
  part: PromptSlotDef,
  value: PromptEdit,
) {
  const reason = checkEdit(part, value);
  if (reason) throw Error(reason);
  const id = slotKey(file.id, part.key);
  if (sameValue(value, original(part))) delete edits[id];
  else edits[id] = { ...value, base: value.base ?? baseOf(part.defaultText) };
}

export function markdown(file: PromptFileDef, edits: PromptEdits) {
  const parts = file.slots.map((part) => {
    const value = edits[slotKey(file.id, part.key)] ?? original(part);
    if (
      /^## /m.test(value.text) ||
      (value.temperature === undefined && /^温度[:：]/.test(value.text))
    )
      throw Error(
        "「" +
          file.name +
          " · " +
          part.label +
          "」正文包含保留的段首标记，无法导出 Markdown",
      );
    return { part, value };
  });
  const lines = [
    "---",
    "id: " + file.id,
    "# base 记录各段编辑时使用的内置版本，请保留",
    "base: " +
      parts
        .map(
          ({ part, value }) =>
            part.key + "=" + (value.base ?? baseOf(part.defaultText)),
        )
        .join(" "),
    "---",
    "",
    "> " + file.name + " —— " + file.description,
    '> 按 "## 段名" 分段编辑，请保留段名和双花括号内的变量。',
  ];
  if (parts.some(({ value }) => value.temperature !== undefined))
    lines.push("> 段首温度范围为 0 到 2。数值越低越稳定，越高越发散。");
  lines.push("");
  for (const { part, value } of parts) {
    lines.push("## " + part.label, "");
    if (value.temperature !== undefined)
      lines.push("温度：" + value.temperature, "");
    lines.push(value.text, "");
  }
  return lines.join("\n");
}

export function previewMarkdown(raw: string, edits: PromptEdits) {
  const source = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const header = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  const id = header?.[1].match(/^id:[ \t]*([\w-]+)[ \t]*$/m)?.[1];
  const file = scenes.find((item) => item.id === id);
  if (!header || !file)
    throw Error("无法识别场景，请选用砚舟提示词 Markdown 文件");
  const versions = header[1].match(/^base:[ \t]*(.*)$/m)?.[1]?.trim();
  const bases = new Map<string, string>();
  for (const pair of versions ? versions.split(/\s+/) : []) {
    const match = pair.match(/^([\w-]+)=([a-z0-9]{1,7})$/);
    if (!match || bases.has(match[1])) throw Error("提示词默认版本标识异常");
    bases.set(match[1], match[2]);
  }
  const body = source.slice(header[0].length);
  const headings = [...body.matchAll(/^## (.+)$/gm)];
  if (!headings.length) throw Error("未找到提示词分段");
  const seen = new Set<string>();
  const changes: {
    part: PromptSlotDef;
    before: PromptEdit;
    after: PromptEdit;
  }[] = [];
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    const label = heading[1].trim();
    const part = file.slots.find((p) => p.label === label);
    if (!part || seen.has(part.key))
      throw Error("未知或重复的提示词分段「" + label + "」");
    seen.add(part.key);
    const before = edits[slotKey(file.id, part.key)] ?? original(part);
    const base = bases.get(part.key);
    let text = body
      .slice(heading.index! + heading[0].length, headings[i + 1]?.index)
      .replace(/^\n\n?/, "")
      .replace(i + 1 < headings.length ? /\n\n?$/ : /\n$/, "");
    let temperature = before.temperature;
    const temp = text.match(/^温度[:：][ \t]*([^\n]*)\n\n?/);
    if (temp) {
      temperature = temp[1].trim() ? Number(temp[1]) : NaN;
      text = text.slice(temp[0].length);
    }
    // A file made with an earlier default may contain user edits. Preserve
    // those and mark the outdated base for comparison in the editor.
    if (base && base === baseOf(text) && base !== baseOf(part.defaultText))
      text = part.defaultText;
    const after = {
      text,
      temperature,
      base: text === part.defaultText ? undefined : base,
    };
    const reason = checkEdit(part, after);
    if (reason) throw Error("「" + label + "」" + reason);
    if (
      !sameValue(before, after) ||
      updated(part, after) !== updated(part, before)
    )
      changes.push({ part, before, after });
  }
  return { file, changes, count: seen.size };
}
