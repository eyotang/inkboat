import {
  initialImages,
  readImageSettings,
  sdCode,
  type ImageSettings,
} from "./imageModels.ts";
import {
  readProfiles,
  validModel,
  type ModelProfile,
} from "./modelProfiles.ts";

export const textGroups = [
  "text_assist",
  "workflow_book",
  "agent_planner",
  "agent_writer",
  "agent_critic",
  "agent_indexer",
  "weixin",
  "background",
] as const;
export const privateGroups = [
  "legacyChat",
  "analysis",
  "intro",
  "writer",
] as const;
export type ModelBank = {
  text: ModelProfile[];
  images: ImageSettings;
  choices: Record<string, string>;
};
export function validateBank(bank: ModelBank): ModelBank {
  const text = readProfiles(JSON.stringify(bank.text));
  const images = readImageSettings(JSON.stringify(bank.images));
  const choices: Record<string, string> = {};
  for (const key of [...textGroups, ...privateGroups]) {
    const code = bank.choices[key];
    if (code && !validModel(code)) throw Error("默认模型代码异常");
    if (code) choices[key] = code;
  }
  return { text, images, choices };
}
export function mergeModels(local: ModelBank, incoming: ModelBank) {
  const text = local.text.slice(),
    profiles = local.images.profiles.slice();
  const all = [...text, ...profiles];
  const ids = new Set(all.map((p) => p.ewId).filter((v) => v != null));
  const accepted = new Set<string>();
  let kept = 0;
  for (const row of [...incoming.text, ...incoming.images.profiles]) {
    const kind = "parameters" in row ? "text" : "image";
    if (kind === "image" && row.code === sdCode) continue;
    const existing = (kind === "text" ? text : profiles).find(
      (p) => p.code === row.code,
    );
    if (existing || (row.ewId != null && ids.has(row.ewId))) {
      kept++;
      if (
        existing?.enabled &&
        (!ids.has(row.ewId!) || existing.ewId === row.ewId)
      )
        accepted.add(kind + row.code);
      continue;
    }
    if (row.ewId != null) ids.add(row.ewId);
    if ("parameters" in row) text.push(row as ModelProfile);
    else profiles.push(row);
    if (row.enabled) accepted.add(kind + row.code);
  }
  const choices = { ...local.choices };
  for (const group of [...textGroups, ...privateGroups]) {
    const code = incoming.choices[group];
    if (!choices[group] && code && accepted.has("text" + code))
      choices[group] = code;
  }
  const index = profiles.findIndex((p) => p.code === sdCode);
  const sd = profiles[index];
  const configured =
    local.images.sdConfigured ??
    (local.images.selected === sdCode ||
      !sd.enabled ||
      sd.name !== initialImages().profiles[0].name);
  if (incoming.images.sdConfigured && configured) kept++;
  if (incoming.images.sdConfigured && !configured) {
    profiles[index] = incoming.images.profiles.find((p) => p.code === sdCode)!;
    if (profiles[index].enabled) accepted.add("image" + sdCode);
  }
  const target = incoming.images.selected;
  const selected =
    local.images.selected || (accepted.has("image" + target) ? target : "");
  return {
    bank: validateBank({
      text,
      images: {
        ...local.images,
        profiles,
        selected,
        ...(incoming.images.sdConfigured ? { sdConfigured: true } : {}),
      },
      choices,
    }),
    kept,
  };
}
export const emptyModels = (): ModelBank => ({
  text: [],
  images: initialImages(),
  choices: {},
});
