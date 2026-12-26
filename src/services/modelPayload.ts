import { type ModelParameters } from "../core/modelProfiles.ts";
import { type Provider } from "../core/providers.ts";
import { extraParameters } from "../core/modelExtras.ts";
type ChatPayload = {
  model: string;
  messages: unknown[];
  tools?: unknown[];
  stream?: boolean;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  enable_thinking?: boolean;
};
export function thinkingFields(id: Provider["id"] | "local", think?: boolean) {
  if (think === undefined) return {};
  switch (id) {
    case "bigmodel":
    case "deepseek":
    case "volcengine":
      return { thinking: { type: think ? "enabled" : "disabled" } };
    case "aliyun":
    case "siliconflow":
      return { enable_thinking: think };
    case "openrouter":
      return { reasoning: { enabled: think } };
    case "gemini":
    case "local":
      return think ? {} : { reasoning_effort: "none" };
    default:
      return {};
  }
}

// The compatible API has no num_ctx. Use the upstream ledger's estimate for
// the complete request (including tool schemas) and cap the output allowance.
// Never silently truncate an author's input to fit a budget.
export function contextBudget(body: ChatPayload, context?: number) {
  if (context === undefined) return;
  const size = JSON.stringify([body.messages, body.tools]).length;
  const remaining = context - Math.ceil(size / 1.7);
  if (remaining <= 0) throw Error("输入预计超出当前模型的最大上下文");
  if (body.max_tokens !== undefined || remaining < 16384)
    body.max_tokens = Math.min(body.max_tokens ?? remaining, remaining);
}
export function remotePayload(
  json: string,
  target: { provider: Provider; model: string },
  params: ModelParameters,
) {
  const data: ChatPayload = JSON.parse(json);
  if (data.model !== target.model || !Array.isArray(data.messages))
    throw Error("云端模型或消息不匹配");
  const id = target.provider.id;
  if (id === "openai") {
    if (data.max_tokens !== undefined) {
      data.max_completion_tokens = data.max_tokens;
      delete data.max_tokens;
    }
    if (/^(o\d|gpt-5)/i.test(target.model)) delete data.temperature;
  }
  Object.assign(
    data,
    thinkingFields(id, params.think),
    extraParameters(params.extraParams, true, id === "claude"),
  );
  if (id === "kimi" && /^kimi-k2\.[5-9]/i.test(target.model)) {
    // Let the model select its required sampling values for the active thinking mode.
    delete data.temperature;
    delete data.top_p;
  }
  if (id === "aliyun" && !data.stream) data.enable_thinking = false;
  return JSON.stringify(data);
}
