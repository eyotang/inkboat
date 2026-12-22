import {
  checkEdit,
  renderPrompt,
  scenes,
  slotKey,
  type PromptEdits,
} from "./catalog.ts";
import type { PromptSlotDef } from "./types.ts";

const parts = new Map<string, PromptSlotDef>();
for (const scene of scenes) {
  for (const slot of scene.slots) parts.set(slotKey(scene.id, slot.key), slot);
}

// Supplying no variables leaves the template intact. A caller that renders a
// template must provide every variable; substitution is deliberately one pass.
export function resolvePrompt(
  edits: PromptEdits | undefined,
  scene: string,
  key: string,
  values?: Record<string, string>,
) {
  const id = slotKey(scene, key);
  const part = parts.get(id);
  if (!part) throw Error("未知提示词段 " + id);
  const edit = edits?.[id];
  if (edit) {
    const error = checkEdit(part, edit);
    if (error) throw Error(error);
  }
  const text = edit?.text ?? part.defaultText;
  const temperature = edit?.temperature ?? part.defaultTemperature;
  if (values)
    for (const name of part.variables ?? [])
      if (!Object.hasOwn(values, name) || typeof values[name] !== "string")
        throw Error("缺少提示词变量 " + name);
  return {
    text: values ? renderPrompt(text, values) : text,
    temperature,
    custom:
      text !== part.defaultText || temperature !== part.defaultTemperature,
  };
}

export function promptOverride(
  edits: PromptEdits | undefined,
  scene: string,
  key: string,
  values?: Record<string, string>,
) {
  if (!edits?.[slotKey(scene, key)]) return;
  const part = resolvePrompt(edits, scene, key, values);
  return part.custom ? part : undefined;
}

// The review pane keeps the entire preview, including the system instructions.
// Existing endpoints retain their unedited payload. Edited scenes send the two
// parts separately, without adding a generic writing instruction to the user.
export type PromptMessages = { system: string; user: string };
export function promptMessages(
  system: ReturnType<typeof resolvePrompt>,
  user: string,
  task?: ReturnType<typeof resolvePrompt>,
): PromptMessages | undefined {
  if (system.custom || task?.custom) return { system: system.text, user };
}
