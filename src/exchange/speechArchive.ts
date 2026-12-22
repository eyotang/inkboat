import {
  defaultSpeech,
  singaporeBase,
  speechEndpoint,
  providerIds,
  type SpeechProvider,
} from "../core/speech.ts";
import {
  mergePresets,
  preset,
  type SpeechBank,
  type SpeechTransfer,
  type Preset,
} from "../core/speechPresets.ts";
type Settings = Record<string, string>;
type Row = Record<string, any>;
const key = "ew-speech-profiles";
const base = (p: SpeechProvider) =>
  p === "aliyun"
    ? "https://dashscope.aliyuncs.com"
    : p === "openai"
      ? "https://api.openai.com/v1"
      : "";
function read(raw?: string) {
  try {
    return JSON.parse(raw ?? "{}");
  } catch {
    return null;
  }
}
function decodeProfile(row: Row) {
  if (
    !row ||
    !providerIds.includes(row.provider) ||
    typeof row.id !== "string" ||
    row.enabled === false
  )
    return;
  const provider = row.provider as SpeechProvider;
  const region =
    provider === "aliyun" &&
    String(row.baseUrl).replace(/\/+$/, "") === singaporeBase
      ? "singapore"
      : undefined;
  const origin = region ? singaporeBase : base(provider);
  const endpoint = speechEndpoint({ ...defaultSpeech(provider), region });
  if (row.endpoint && row.endpoint !== endpoint) return;
  if (
    origin &&
    row.baseUrl != null &&
    String(row.baseUrl).replace(/\/+$/, "") !== origin &&
    row.baseUrl !== endpoint
  )
    return;
  if (row.signingHost || row.headers || row.extraParams) return;
  return preset({
    ...defaultSpeech(provider),
    ...row,
    region,
    timeoutSeconds: Number(row.timeoutMs ?? 60000) / 1000,
  });
}
export function readSpeech(
  settings: Settings,
  cfg: Row,
): SpeechTransfer | undefined {
  const raw = settings[key],
    file = read(raw),
    models = read(settings["ew-local-ai-models"])?.models;
  const valid = file?.version === 1 && Array.isArray(file.profiles);
  const list: Row[] = valid ? [...file.profiles] : [];
  let skipped = raw !== undefined && !valid ? 1 : 0;
  const known = new Set(list.map((p) => p?.id));
  if (Array.isArray(models))
    for (const m of models) {
      if (m?.scene !== "audio" || !Number.isFinite(Number(m.id))) continue;
      const id = "legacy-audio-" + m.id;
      if (known.has(id)) continue;
      const selected = String(cfg.cloudModelCode) === String(m.id);
      list.push({
        id,
        provider: "openai",
        name: m.name || m.modelCode || "已迁移语音服务",
        baseUrl: m.baseUrl ?? "",
        model: m.modelCode,
        voice: (selected && cfg.cloudVoice) || m.ttsVoice || "alloy",
        format:
          ((selected && cfg.cloudFormat) || m.ttsFormat) === "wav"
            ? "wav"
            : "mp3",
        enabled: m.status !== 0,
        extraParams: m.extraParams,
        updatedAt: 1,
      });
      known.add(id);
    }
  const requested = cfg.engine === "cloud" || cfg.engine === "openai-speech";
  if (raw === undefined && !list.length && !requested) return;
  const profiles = mergePresets(
    [],
    list.flatMap((row) => {
      const item = decodeProfile(row);
      return item ? [item] : [];
    }),
  );
  skipped += list.length - profiles.length;
  const activeId = String(
    cfg.cloudProfileId ||
      (cfg.cloudModelCode != null ? "legacy-audio-" + cfg.cloudModelCode : ""),
  );
  return {
    profiles,
    activeId,
    requested,
    enabled: requested && profiles.some((p) => p.id === activeId),
    skipped,
  };
}
function wireProfile({ id, name, profile, updatedAt }: Preset) {
  const { provider, voice, format, model } = profile;
  return {
    id,
    name,
    provider,
    voice,
    format,
    model,
    enabled: true,
    timeoutMs: (profile.timeoutSeconds ?? 60) * 1000,
    updatedAt: updatedAt ?? 0,
    baseUrl: profile.region === "singapore" ? singaporeBase : base(provider),
    apiKey: "",
    secretKey: "",
    secretId: "",
    appId: "",
    headers: "",
    endpoint: "",
    signingHost: "",
    extraParams: "",
  };
}
export function writeSpeech(settings: Settings, bank: SpeechBank) {
  const profiles = bank.profiles.map(wireProfile);
  if (profiles.length || settings[key] !== undefined)
    settings[key] = JSON.stringify({ version: 1, profiles });
  const current = profiles.find((p) => p.id === bank.activeId);
  return {
    engine: bank.enabled && current ? "cloud" : "system",
    cloudProfileId: current?.id ?? "",
    cloudConfigVersion: current?.updatedAt ?? 0,
  };
}
