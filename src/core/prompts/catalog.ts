import { WRITING_PROMPT_FILES } from "./defaults-writing.ts";
import { WORKFLOW_PROMPT_FILES } from "./defaults-workflow.ts";
import { MISC_PROMPT_FILES } from "./defaults-misc.ts";
import type { PromptSlotDef } from "./types.ts";

export const scenes = [
  ...WRITING_PROMPT_FILES,
  ...WORKFLOW_PROMPT_FILES,
  ...MISC_PROMPT_FILES,
];
export const slotCount = scenes.reduce((n, group) => n + group.slots.length, 0);
export type PromptEdit = { text: string; temperature?: number; base?: string };
export type PromptEdits = Record<string, PromptEdit>;
export const slotKey = (scene: string, slot: string) => scene + "." + slot;

export function checkEdit(slot: PromptSlotDef, edit: PromptEdit) {
  if (typeof edit?.text !== "string" || !edit.text.trim())
    return "请填写提示词";
  if (
    edit.base !== undefined &&
    (typeof edit.base !== "string" || !/^[a-z0-9]{1,7}$/.test(edit.base))
  )
    return "提示词默认版本标识异常";
  const names = slot.variables ?? [];
  for (const key of names)
    if (!edit.text.includes("{{" + key + "}}"))
      return "请保留变量 {{" + key + "}}";
  for (const [, key] of edit.text.matchAll(/{{([^{}]+)}}/g))
    if (!names.includes(key)) return "无法识别变量 {{" + key + "}}";
  if (slot.defaultTemperature === undefined) {
    if (edit.temperature !== undefined) return "本段不支持温度设置";
  } else if (
    edit.temperature === undefined ||
    !Number.isFinite(edit.temperature) ||
    edit.temperature < 0 ||
    edit.temperature > 2
  )
    return "请输入 0 到 2 之间的温度";
  return "";
}

export function validatePromptEdits(edits: PromptEdits) {
  if (!edits || Array.isArray(edits) || typeof edits !== "object")
    throw Error("提示词设置异常");
  for (const [id, edit] of Object.entries(edits)) {
    const slot = scenes
      .find((s) => s.id === id.split(".")[0])
      ?.slots.find((s) => s.key === id.split(".")[1]);
    if (!slot || id.split(".").length !== 2 || checkEdit(slot, edit))
      throw Error("场景提示词异常");
  }
}

export function renderPrompt(text: string, values: Record<string, string>) {
  return text.replace(/{{([^{}]+)}}/g, (_, name: string) => values[name]);
}
