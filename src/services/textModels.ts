import { compatiblePrefix, validModel } from "../core/modelProfiles.ts";
import {
  DeclinedRequest,
  isRemote,
  remoteCode,
  remoteListTarget,
  validApiKey,
  type Authorization,
} from "../core/providers.ts";
import { root } from "./compatible.ts";

// Discovery is always a separate user action. It accepts a provider without
// a selected model, but never an address or an advertised next-page URL.
export async function listTextModels(
  code: string,
  signal: AbortSignal,
  authorize?: Authorization,
  request = fetch,
): Promise<string[]> {
  signal.throwIfAborted();
  const target = remoteListTarget(code);
  if (isRemote(code) && !target) throw Error("无效的模型列表地址");
  const compatible =
    !!target ||
    code.trim() === compatiblePrefix.trim() ||
    code.trim().startsWith(compatiblePrefix);
  if (
    !target &&
    code.trim() &&
    code.trim() !== compatiblePrefix.trim() &&
    !validModel(code)
  )
    throw Error("无效的模型列表地址");
  const url = target?.url ?? root + (compatible ? "/v1/models" : "/api/tags");
  const headers: Record<string, string> = {};
  let key: string | undefined;
  if (target) {
    if (!authorize) throw Error("云端模型未授权");
    key = await authorize(
      code,
      JSON.stringify({ method: "GET" }),
      signal,
      "models",
    );
    signal.throwIfAborted();
    if (!validApiKey(key)) throw Error("无效的 API Key");
    if (target.provider.id === "claude") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
    } else headers.Authorization = "Bearer " + key;
  }
  const controller = new AbortController(),
    stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, 15000);
  try {
    const response = await request(url, {
      method: "GET",
      headers,
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (
      !response.ok ||
      Number(response.headers?.get("content-length")) > 4194304
    )
      throw Error();
    const data = (await response.json()) as {
      models?: unknown[];
      data?: unknown[];
      error?: unknown;
    };
    controller.signal.throwIfAborted();
    const items = compatible ? data.data : data.models;
    if (data.error || !Array.isArray(items) || items.length > 20000)
      throw Error();
    const names = new Set<string>();
    for (const item of items) {
      if (
        !item ||
        typeof item !== "object" ||
        "remote_model" in item ||
        "remote_host" in item
      )
        continue;
      const id = (item as { id?: unknown; name?: unknown })[
        compatible ? "id" : "name"
      ];
      if (
        typeof id !== "string" ||
        id !== id.trim() ||
        !id ||
        id.length > 120 ||
        (key && id.includes(key))
      )
        continue;
      if (
        !validModel(target ? remoteCode(target.provider, id) : id) ||
        id.startsWith(compatiblePrefix) ||
        isRemote(id)
      )
        continue;
      names.add(id);
    }
    return [...names].sort();
  } catch {
    if (signal.aborted) throw new DeclinedRequest();
    throw Error("模型列表读取失败，请核对服务与授权");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
