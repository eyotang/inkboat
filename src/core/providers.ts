import { cliTarget } from "./cliModels.ts";
// Cloud model presets in the reference implementation 819f83e, AiModelSettingsPane.vue.
// A book may carry a model ID but cannot supply a hostname, credential or consent.
export const claudePreset = {
  id: "claude",
  name: "Claude",
  base: "https://api.anthropic.com/v1",
  maxContext: 200000,
  maxOutputTokens: 16384,
} as const;
export const providers = [
  { id: "deepseek", name: "DeepSeek", base: "https://api.deepseek.com" },
  {
    id: "aliyun",
    name: "通义千问",
    base: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  },
  { id: "openai", name: "OpenAI", base: "https://api.openai.com/v1" },
  { id: "minimax", name: "MiniMax", base: "https://api.minimaxi.com/v1" },
  {
    id: "volcengine",
    name: "火山方舟",
    base: "https://ark.cn-beijing.volces.com/api/v3",
  },
  {
    id: "bigmodel",
    name: "智谱 GLM",
    base: "https://open.bigmodel.cn/api/paas/v4",
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    base: "https://api.siliconflow.cn/v1",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
  },
  {
    id: "gemini",
    name: "Gemini 兼容",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
  },
  claudePreset,
  { id: "kimi", name: "Kimi", base: "https://api.moonshot.cn/v1" },
  { id: "xai", name: "xAI Grok", base: "https://api.x.ai/v1" },
] as const;
export type Provider = (typeof providers)[number];
export const providerUrl = (provider: Provider) =>
  provider.base +
  (provider.id === "claude" ? "/messages" : "/chat/completions");
export const remoteCode = (provider: Provider, name: string) =>
  "[远程:" + provider.id + "] " + name.trim();
export const isRemote = (code?: string) =>
  typeof code === "string" && code.trim().startsWith("[远程:");
export function remoteTarget(code?: string) {
  const match =
    /^\[远程:([a-z]+)\] ([a-zA-Z0-9_.-][a-zA-Z0-9_.:/-]{0,119})$/.exec(
      code?.trim() ?? "",
    );
  if (!match || match[2].includes("://") || /cloud/i.test(match[2])) return;
  const provider = providers.find((p) => p.id === match[1]);
  if (provider)
    return {
      provider,
      model: match[2],
      url: providerUrl(provider),
    };
}
export function destination(code?: string) {
  return isRemote(code)
    ? "云端 · " +
        (cliTarget(code)?.provider.name ??
          remoteTarget(code)?.provider.name ??
          "无效配置")
    : "本机 127.0.0.1:11434";
}
export type StudyReview = {
  approval?: object;
  label: string;
  verify: () => void;
};
export type Authorization = (
  code: string,
  body: string,
  signal?: AbortSignal | null,
  endpoint?: "image" | "imageModels" | "models",
  temporaryKey?: string,
  study?: StudyReview,
) => Promise<string>;
export class DeclinedRequest extends Error {
  constructor() {
    super("已取消云端请求");
  }
}

// Defaults from AiModelSettingsPane. Optional thinking means use the model's
// own default, including when the provider lacks a portable switch.
type Interface = Provider["id"] | "local";
const presets: Record<Interface, readonly [number, number, boolean?]> = {
  openai: [128000, 16384],
  deepseek: [1000000, 32768, false],
  minimax: [200000, 16384],
  aliyun: [131072, 16384, false],
  volcengine: [256000, 32768, false],
  kimi: [262144, 8192],
  bigmodel: [200000, 65536, false],
  siliconflow: [131072, 16384, false],
  openrouter: [200000, 32768],
  gemini: [1000000, 65536],
  claude: [claudePreset.maxContext, claudePreset.maxOutputTokens],
  xai: [131072, 16384],
  local: [32768, 16384, false],
};
export function providerDefaults(id: Interface) {
  const [context, output, think] = presets[id];
  return { context, output, think };
}
export function thinkingSupport(id: Interface): "both" | "off" | "none" {
  if (id === "local" || id === "gemini") return "off";
  return [
    "deepseek",
    "bigmodel",
    "volcengine",
    "aliyun",
    "siliconflow",
    "openrouter",
  ].includes(id)
    ? "both"
    : "none";
}
export function remoteListTarget(code: string) {
  const provider =
    remoteTarget(code)?.provider ??
    providers.find(
      (p) => code === remoteCode(p, "") || code === remoteCode(p, "").trim(),
    );
  return provider ? { provider, url: provider.base + "/models" } : undefined;
}
export const validApiKey = (key: unknown): key is string =>
  typeof key === "string" && /^[!-~]{1,4096}$/.test(key);
