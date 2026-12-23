// Fixed destinations mirror the reference implementation's four speech presets. Only the
// non-secret profile and selected engine survive a relaunch.
export const speechProviders = {
  tencent: {
    label: "腾讯云",
    url: "https://tts.tencentcloudapi.com/",
    model: "",
    voice: "1001",
    format: "mp3",
    fields: ["secretId", "secretKey"],
  },
  aliyun: {
    label: "阿里云百炼",
    url: "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
    model: "qwen3-tts-flash",
    voice: "Cherry",
    format: "wav",
    fields: ["apiKey"],
  },
  xfyun: {
    label: "科大讯飞",
    url: "wss://tts-api.xfyun.cn/v2/tts",
    model: "",
    voice: "xiaoyan",
    format: "mp3",
    fields: ["appId", "apiKey", "secretKey"],
  },
  openai: {
    label: "OpenAI 兼容服务",
    url: "https://api.openai.com/v1/audio/speech",
    model: "tts-1",
    voice: "alloy",
    format: "mp3",
    fields: ["apiKey"],
  },
} as const;
export type SpeechProvider = keyof typeof speechProviders;
export const providerIds = Object.keys(speechProviders) as SpeechProvider[];
export type SecretName =
  (typeof speechProviders)[SpeechProvider]["fields"][number];
export type SpeechSecrets = Partial<Record<SecretName, string>>;
export type SpeechProfile = {
  timeoutSeconds?: number;
  region?: "singapore";
  provider: SpeechProvider;
  model: string;
  voice: string;
  format: "mp3" | "wav";
};
export type SpeechAudio = {
  bytes: Uint8Array;
  format: SpeechProfile["format"];
};
export type Synthesize = (
  profile: SpeechProfile,
  text: string,
  keys: SpeechSecrets,
  signal: AbortSignal,
) => Promise<SpeechAudio>;
export type SpeechReviewState = {
  entered?: SpeechSecrets;
  profile: SpeechProfile;
  lines: string[];
  sample: boolean;
  saved: boolean;
  cancel(): void;
  send(keys: SpeechSecrets, remember: boolean): void;
};
export const sampleLine = "这是普通话语音试听，愿你写作顺利。";
export const maxSpeechBytes = 8 * 1024 * 1024;
export function defaultSpeech(provider: SpeechProvider): SpeechProfile {
  const { model, voice, format } = speechProviders[provider];
  return { provider, model, voice, format };
}
export const singaporeBase = "https://dashscope-intl.aliyuncs.com";
export function speechEndpoint(p:SpeechProfile) {
  return p.provider==="aliyun"&&p.region==="singapore"
    ? singaporeBase + "/api/v1/services/aigc/multimodal-generation/generation"
    : speechProviders[p.provider].url;
}
export function speechError(p: SpeechProfile) {
  if (!p || !Object.hasOwn(speechProviders, p.provider))
    return "请选择语音服务";
  const preset = speechProviders[p.provider];
  if(p.region!==undefined&&(p.provider!=="aliyun"||p.region!=="singapore"))return "不支持的语音服务地域";
  if (
    p.timeoutSeconds !== undefined &&
    (!Number.isSafeInteger(p.timeoutSeconds) ||
      p.timeoutSeconds < 5 ||
      p.timeoutSeconds > 300)
  )
    return "请求超时应为 5 到 300 秒之间的整数";
  if (typeof p.voice !== "string" || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(p.voice))
    return "请填写有效的音色 ID";
  if (p.provider === "tencent" && !/^[1-9]\d{0,8}$/.test(p.voice))
    return "腾讯云音色 ID 须为正整数";
  if (
    preset.model &&
    (typeof p.model !== "string" || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(p.model))
  )
    return "请填写有效的语音模型名称";
  if (
    !["wav", "mp3"].includes(p.format) ||
    (["aliyun", "xfyun"].includes(p.provider) && p.format !== preset.format)
  )
    return "不支持的音频格式";
  return "";
}
export function validSecrets(provider: SpeechProvider, keys: SpeechSecrets) {
  return speechProviders[provider].fields.every(
    (f) =>
      typeof keys[f] === "string" &&
      /^[!-~]{1,4096}$/.test(keys[f]!) &&
      !/["\\]/.test(keys[f]!),
  );
}
export const audioDefaults = { pitch: 1, volume: 1, speed: 1, cache: true };
export function audioControls(raw: string | null) {
  const parsed = raw ? JSON.parse(raw) : null;
  return {
    speed:
      Number.isFinite(parsed?.speed) && parsed.speed >= 0.5 && parsed.speed <= 2
        ? Number(parsed.speed)
        : 1,
    pitch:
      Number.isFinite(parsed?.pitch) && parsed.pitch >= 0.5 && parsed.pitch <= 2
        ? Number(parsed.pitch)
        : 1,
    volume:
      Number.isFinite(parsed?.volume) &&
      parsed.volume >= 0 &&
      parsed.volume <= 1
        ? Number(parsed.volume)
        : 1,
    cache: parsed?.cache !== false,
  };
}
