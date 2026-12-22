import {
  emptyModels,
  privateGroups,
  textGroups,
  type ModelBank,
} from "../core/modelBank.ts";
import { readImageSettings, sdCode } from "../core/imageModels.ts";
import {
  codeOnly,
  compatiblePrefix,
  profileError,
  type ModelProfile,
} from "../core/modelProfiles.ts";
import {
  providers,
  providerDefaults,
  remoteCode,
  remoteTarget,
} from "../core/providers.ts";
type Settings = Record<string, string>;
type Row = Record<string, any>;
const key = "ew-local-ai-models",
  local = "http://127.0.0.1:11434/v1";
export type ModelTransfer = {
  bank: ModelBank;
  skipped: number;
  unbound: number;
};
function decode(row: Row) {
  if (
    !row ||
    !Number.isSafeInteger(row.id) ||
    !row.id ||
    typeof row.modelCode !== "string" ||
    !row.modelCode.trim() ||
    typeof row.name !== "string" ||
    typeof row.baseUrl !== "string" ||
    (row.protocol && row.protocol !== "openai_compatible")
  )
    return;
  const base = row.baseUrl.trim().replace(/\/+$/, "");
  const provider = providers.find((p) => p.base === base);
  if (!provider && base !== local) return;
  const model = row.modelCode.trim();
  if (model.startsWith("[") || /[:][/][/]/.test(model)) return;
  const code = provider
    ? remoteCode(provider, model)
    : (row.inkboatTransport === "ollama" && row.scene === "text"
        ? ""
        : compatiblePrefix) + model;
  const common = {
    code,
    name: row.name,
    enabled: row.status !== 0,
    ewId: row.id,
    ...(typeof row.createTime === "string" &&
    row.createTime.length <= 40 &&
    Number.isFinite(Date.parse(row.createTime))
      ? { ewCreated: row.createTime }
      : {}),
  };
  if (row.scene === "image") return common;
  if (row.scene !== "text") return;
  const defaults = providerDefaults(provider?.id ?? "local");
  const think =
    row.thinking === "on"
      ? true
      : row.thinking === "off"
        ? false
        : row.thinking === "default"
          ? undefined
          : defaults.think;
  const item: ModelProfile = {
    ...common,
    wait: row.testWaitSeconds ?? (provider ? 120 : 300),
    parameters: {
      context: row.maxContext ?? defaults.context,
      output:
        row.maxOutputTokens ??
        Math.min(row.maxContext ?? defaults.context, defaults.output),
      ...(think !== undefined ? { think } : {}),
      ...(row.extraParams ? { extraParams: row.extraParams } : {}),
      ...(row.inkboatTemperature !== undefined
        ? { temperature: row.inkboatTemperature }
        : {}),
      ...(row.inkboatTopP !== undefined ? { topP: row.inkboatTopP } : {}),
    },
  };
  if (!profileError(item)) return item;
}
export function readModels(settings: Settings): ModelTransfer | undefined {
  if (!Object.hasOwn(settings, key)) return;
  let file: Row;
  try {
    file = JSON.parse(settings[key]);
  } catch {
    throw Error("模型配置不是有效的 JSON");
  }
  if (file?.version !== 1 || !Array.isArray(file.models))
    throw Error("模型配置版本或结构不受支持");
  if (
    file.models.length &&
    file.models.every(
      (row: Row) => row?.scene === "audio" || row?.scene === "embedding",
    ) &&
    !file.inkboat?.sd
  )
    return;
  const bank = emptyModels(),
    seen = new Set<number>();
  let skipped = 0,
    unbound = 0;
  for (const row of file.models
    .slice()
    .sort(
      (a: Row, b: Row) => (a?.sort ?? 0) - (b?.sort ?? 0) || a?.id - b?.id,
    )) {
    if (row?.scene === "audio" || row?.scene === "embedding") continue;
    const item = decode(row);
    if (!item || seen.has(row.id)) {
      skipped++;
      continue;
    }
    seen.add(row.id);
    if ("parameters" in item) {
      if (bank.text.some((p) => p.code === item.code)) {
        skipped++;
        continue;
      }
      bank.text.push(item);
    } else {
      try {
        bank.images = readImageSettings(
          JSON.stringify({
            ...bank.images,
            profiles: [...bank.images.profiles, item],
          }),
        );
      } catch {
        skipped++;
      }
    }
  }
  for (const group of [...textGroups, "image_generation"]) {
    const value = file.preferences?.[group];
    if (value == null || value === "") continue;
    const image = group === "image_generation";
    const row = (image ? bank.images.profiles : bank.text).find(
      (p) => p.ewId != null && String(p.ewId) === String(value) && p.enabled,
    );
    if (!row) {
      unbound++;
      continue;
    }
    if (image) bank.images.selected = row.code;
    else bank.choices[group] = row.code;
  }
  const extra = file.inkboat;
  for (const group of privateGroups) {
    const chosen = bank.text.find(
      (row) => row.enabled && row.ewId === extra?.[group],
    );
    if (chosen) bank.choices[group] = chosen.code;
  }
  if (extra?.sd) {
    try {
      const sd = {
        code: sdCode,
        name: extra.sd.name,
        enabled: extra.sd.enabled,
      };
      bank.images = readImageSettings(
        JSON.stringify({
          profiles: [sd, ...bank.images.profiles.slice(1)],
          sdConfigured: true,
          selected:
            sd.enabled && extra.sd.selected === true
              ? sdCode
              : bank.images.selected,
        }),
      );
    } catch {
      skipped++;
    }
  }
  return { bank, skipped, unbound };
}
// Older local rows have no external number. Give the same endpoint and model
// a stable negative identifier across repeated exports and source batches.
function stableId(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i++)
    hash = (hash * 31 + value.charCodeAt(i)) % 281474976710597;
  return -1 - hash;
}
export function writeModels(settings: Settings, bank: ModelBank) {
  const models: Row[] = [],
    preferences: Settings = {};
  const used = new Set<number>();
  const ids = new Map<string, number>();
  for (const item of [...bank.text, ...bank.images.profiles]) {
    if (!("parameters" in item) && item.code === sdCode) continue;
    if (item.ewId != null) {
      if (used.has(item.ewId)) throw Error("模型编号重复");
      used.add(item.ewId);
    }
  }
  for (const item of [...bank.text, ...bank.images.profiles]) {
    if (!("parameters" in item) && item.code === sdCode) continue;
    const target = remoteTarget(item.code);
    const provider = target?.provider;
    const scene = "parameters" in item ? "text" : "image";
    const params =
      "parameters" in item ? (item as ModelProfile).parameters : {};
    const defaults = providerDefaults(provider?.id ?? "local");
    let id = item.ewId ?? stableId(scene + "\n" + item.code);
    if (item.ewId == null) while (used.has(id)) id--;
    used.add(id);
    ids.set(scene + item.code, id);
    models.push({
      id,
      name: item.name,
      scene,
      provider:
        provider?.id === "gemini" ? "gemini_openai" : (provider?.id ?? "local"),
      protocol: "openai_compatible",
      modelCode: codeOnly(item.code),
      baseUrl: provider?.base ?? local,
      apiKey: "",
      maxContext: params.context ?? defaults.context,
      maxOutputTokens:
        params.output ??
        Math.min(params.context ?? defaults.context, defaults.output),
      status: item.enabled ? 1 : 0,
      sort: models.length + 1,
      createTime: item.ewCreated ?? "",
      thinking:
        params.think === undefined ? "default" : params.think ? "on" : "off",
      extraParams: params.extraParams ?? "",
      testWaitSeconds: "wait" in item ? item.wait : 120,
      ...(!provider && !item.code.startsWith(compatiblePrefix)
        ? { inkboatTransport: "ollama" }
        : {}),
      ...(params.temperature !== undefined
        ? { inkboatTemperature: params.temperature }
        : {}),
      ...(params.topP !== undefined ? { inkboatTopP: params.topP } : {}),
    });
  }
  for (const group of [...textGroups, "image_generation"]) {
    const id = ids.get(
      group === "image_generation"
        ? "image" + bank.images.selected
        : "text" + bank.choices[group],
    );
    if (id !== undefined) preferences[group] = String(id);
  }
  const inkboat: Row = {};
  for (const group of privateGroups) {
    const id = ids.get("text" + bank.choices[group]);
    if (id != null) inkboat[group] = id;
  }
  const sd = bank.images.profiles.find((p) => p.code === sdCode);
  if (
    sd &&
    (bank.images.sdConfigured ??
      (bank.images.selected === sdCode ||
        !sd.enabled ||
        sd.name !== emptyModels().images.profiles[0].name))
  )
    inkboat.sd = {
      name: sd.name,
      enabled: sd.enabled,
      selected: bank.images.selected === sdCode,
    };
  settings[key] = JSON.stringify({
    version: 1,
    models,
    preferences,
    ...(Object.keys(inkboat).length ? { inkboat } : {}),
  });
}
