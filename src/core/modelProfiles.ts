import { cliTarget } from "./cliModels.ts";
import { isRemote, remoteTarget, type Provider } from "./providers.ts";
import { extraParameters } from "./modelExtras.ts";
// Saved locally, separate from the manuscript and its exchange formats.
export const compatiblePrefix = "[v1] ";
export const modelProbe = "连接测试，请只回复“连接成功”。";
export const interfaceLabel = (code: string) =>
  cliTarget(code)?.provider.name ??
  remoteTarget(code)?.provider.name ??
  (code.startsWith(compatiblePrefix) ? "OpenAI 兼容" : "Ollama");
export const codeOnly = (code: string) =>
  cliTarget(code)?.model ??
  remoteTarget(code)?.model ??
  code
    .trim()
    .replace(/^\[v1\] /, "")
    .trim();
export function modelLabel(code: string) {
  const cli = cliTarget(code);
  return cli
    ? (cli.model === "default" ? "默认" : cli.model) + " · " + cli.provider.name
    : codeOnly(code);
}
export function modelCode(code: string, compatible: boolean) {
  const value = codeOnly(code);
  return value && compatible ? compatiblePrefix + value : value;
}
export const canonicalModel = (code: string) =>
  isRemote(code)
    ? code.trim()
    : modelCode(code, code.trim().startsWith(compatiblePrefix));
export function validModel(code: string) {
  if (typeof code !== "string" || /[\r\n]|cloud|:\/\//i.test(code))
    return false;
  if (isRemote(code)) return !!cliTarget(code) || !!remoteTarget(code);
  const name = codeOnly(code);
  return (
    !!name &&
    !name.startsWith("[v1]") &&
    !isRemote(name) &&
    !/[\u0000-\u001f\u007f]/.test(code)
  );
}

export type ModelParameters = {
  temperature?: number;
  context?: number;
  output?: number;
  topP?: number;
  think?: boolean;
  extraParams?: string;
};
export type ModelTestResult = {
  ok: boolean;
  latency: number;
  message: string;
  outcome?: string;
  inputTokens?: number;
  outputTokens?: number;
  reply?: string;
};
export type ModelProfile = {
  ewId?: number;
  ewCreated?: string;
  code: string;
  name: string;
  enabled: boolean;
  parameters: ModelParameters;
  wait: 120 | 300 | 600;
};
export function parameterError(
  p: ModelParameters,
  compatible: boolean,
  provider?: Provider["id"],
) {
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).some(
      (k) =>
        ![
          "temperature",
          "context",
          "output",
          "topP",
          "think",
          "extraParams",
        ].includes(k),
    )
  )
    return "模型参数无效";
  if (
    p.temperature !== undefined &&
    (!Number.isFinite(p.temperature) || p.temperature < 0 || p.temperature > 2)
  )
    return "采样温度须在 0 到 2 之间";
  if (
    p.topP !== undefined &&
    (!Number.isFinite(p.topP) || p.topP <= 0 || p.topP > 1)
  )
    return "Top P 须大于 0 且不超过 1";
  if (
    provider === "claude" &&
    p.temperature !== undefined &&
    (p.temperature > 1 || p.topP !== undefined)
  )
    return "Claude 的温度须为 0 至 1，且不能同时指定 Top P";
  if (
    p.context !== undefined &&
    (!Number.isInteger(p.context) || p.context < 1024 || p.context > 1000000)
  )
    return "最大上下文须为 1024 到 1000000 之间的整数";
  if (
    p.output !== undefined &&
    (!Number.isInteger(p.output) ||
      p.output < 128 ||
      p.output > (p.context ?? 1000000))
  )
    return "最大输出须为至少 128 的整数，且不超过最大上下文";
  if (p.think !== undefined && typeof p.think !== "boolean")
    return "思考模式无效";
  try {
    const extra = extraParameters(
      p.extraParams,
      compatible,
      provider === "claude",
    );
    if (
      typeof extra.thinking_budget === "number" &&
      extra.thinking_budget > (p.output ?? p.context ?? 1000000)
    )
      return "思考预算不能超过输出上限";
  } catch (e) {
    return e instanceof Error ? e.message : "额外请求参数无效";
  }
  return "";
}
export function profileError(row: ModelProfile) {
  if (
    !row ||
    !validModel(row.code) ||
    row.code !== canonicalModel(row.code) ||
    codeOnly(row.code).length > 120
  )
    return "请填写 1 至 120 字符的有效模型代码";
  if (
    (row.ewCreated !== undefined &&
      (typeof row.ewCreated !== "string" ||
        row.ewCreated.length > 40 ||
        !Number.isFinite(Date.parse(row.ewCreated)))) ||
    (row.ewId !== undefined &&
      (!Number.isSafeInteger(row.ewId) || !row.ewId)) ||
    Object.keys(row).some(
      (k) =>
        ![
          "code",
          "name",
          "enabled",
          "parameters",
          "wait",
          "ewId",
          "ewCreated",
        ].includes(k),
    )
  )
    return "模型配置字段无效";
  if (
    typeof row.name !== "string" ||
    !row.name.trim() ||
    row.name.length > 80 ||
    /[\u0000-\u001f\u007f]/.test(row.name)
  )
    return "请填写 1 至 80 字符的模型名称";
  if (typeof row.enabled !== "boolean" || ![120, 300, 600].includes(row.wait))
    return "模型状态或超时设置无效";
  const target = remoteTarget(row.code);
  return parameterError(
    row.parameters,
    !!target || row.code.startsWith(compatiblePrefix),
    target?.provider.id,
  );
}
export function readProfiles(raw: string | null) {
  if (raw === null) return [];
  const list: ModelProfile[] = JSON.parse(raw);
  if (
    !Array.isArray(list) ||
    list.some((row) => profileError(row)) ||
    new Set(list.map((row) => row.code)).size !== list.length
  )
    throw Error("模型列表无效");
  return list;
}
