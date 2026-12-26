import { cliTarget, type CliRun } from "../core/cliModels.ts";
import { cliReply } from "./cliReply.ts";
import { contextBudget, remotePayload } from "./modelPayload.ts";
import { claudeBody } from "./claude.ts";
import {
  isRemote,
  remoteTarget,
  type Authorization,
  validApiKey,
} from "../core/providers.ts";
import {
  type ModelParameters,
  parameterError,
  validModel,
} from "../core/modelProfiles.ts";
import { prefix, root } from "./compatible.ts";

type Options = ModelParameters & {
  cli?: CliRun;
  system?: string;
  workflowScene?: string;
  authorize?: Authorization;
  signal?: AbortSignal;
};
export type InferenceOptions = typeof fetch | Options;
export function inference(
  code: string,
  config: InferenceOptions,
  request: typeof fetch = fetch,
) {
  const cliModel = cliTarget(code);
  const target = remoteTarget(code);
  const claude = target?.provider.id === "claude";
  const { authorize, cli, signal, workflowScene, system, ...params }: Options =
    typeof config === "function" ? {} : config;
  if (isRemote(code) && (!(target || (cli && cliModel)) || !authorize))
    throw Error("云端模型未授权");
  if (!validModel(code)) throw Error("模型名无效");
  const compatible = !!cliModel || !!target || code.trim().startsWith(prefix);
  const issue = parameterError(params, compatible, target?.provider.id);
  if (issue) throw Error(issue);
  // A remote route adds provider-specific fields just before review. Do not
  // apply local-compatible defaults while constructing this intermediary.
  const { think, extraParams, ...common } = params;
  if (typeof config === "function") request = config;
  async function post(endpoint: string, body: string, abort = signal) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    abort?.throwIfAborted();
    if (compatible && params.context !== undefined) {
      const parsed = JSON.parse(body);
      contextBudget(parsed, params.context);
      body = JSON.stringify(parsed);
    }
    if (cliModel) {
      if (!cli || !authorize || endpoint !== root + "/v1/chat/completions")
        throw Error("CLI 模型不可用");
      return cliReply(code, body, cli, authorize, abort);
    }
    if (target) {
      // Resolve only fixed presets. No host or API token comes from the library.
      if (!authorize || endpoint !== root + "/v1/chat/completions")
        throw Error("不支持的云端接口");
      abort?.throwIfAborted();
      if (claude) body = claudeBody(body, target.model);
      body = remotePayload(body, target, params);
      const key = await authorize(code, body, abort);
      abort?.throwIfAborted();
      if (!validApiKey(key)) throw Error("无效的 API Key");
      if (claude) {
        headers["x-api-key"] = key;
        headers["anthropic-version"] = "2023-06-01";
      } else headers.Authorization = "Bearer " + key;
    }
    return request(target?.url ?? endpoint, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      signal: abort ?? AbortSignal.timeout(90000),
      headers,
      body,
    });
  }
  return {
    model: cliModel
      ? prefix + cliModel.model
      : target
        ? prefix + target.model
        : code,
    params: target ? common : params,
    signal,
    workflowScene,
    system,
    post,
    claude,
  };
}
