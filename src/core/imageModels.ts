import { remoteTarget, providers } from "./providers.ts";
import { compatiblePrefix } from "./modelProfiles.ts";

export const sdCode = "sd-webui";
export const sdEndpoint = "http://127.0.0.1:7860/sdapi/v1/txt2img";
export const localImageEndpoint =
  "http://127.0.0.1:11434/v1/images/generations";
export const imageProviders = providers.filter((p) => p.id !== "claude" && p.id !== "kimi");
export function remoteImageTarget(code: string) {
  const target = remoteTarget(code);
  if (target && target.provider.id !== "claude" && target.provider.id !== "kimi")
    return { ...target, url: target.provider.base + "/images/generations" };
}
export function imageTarget(code: string) {
  if (code === sdCode)
    return { url: sdEndpoint, model: sdCode, provider: undefined };
  if (code.startsWith(compatiblePrefix)) {
    const model = code.slice(compatiblePrefix.length);
    if (
      /^[a-zA-Z0-9_.-][a-zA-Z0-9_.:/-]{0,119}$/.test(model) &&
      !/:\/\/|cloud/i.test(model)
    )
      return { url: localImageEndpoint, model, provider: undefined };
    return;
  }
  if (code === code.trim()) return remoteImageTarget(code);
}
export type ImageProfile = {
  ewId?: number;
  ewCreated?: string;
  code: string;
  name: string;
  enabled: boolean;
};
export type ImageSettings = {
  profiles: ImageProfile[];
  selected: string;
  sdConfigured?: boolean;
};
export const initialImages = (): ImageSettings => ({
  profiles: [{ code: sdCode, name: "Stable Diffusion WebUI", enabled: true }],
  selected: "",
});
export function readImageSettings(
  raw: string | null | undefined,
  deviceCatalog = false,
): ImageSettings {
  if (raw == null) return initialImages();
  const data: ImageSettings = JSON.parse(raw);
  if (
    !data ||
    Object.keys(data).some(
      (key) => !["profiles", "selected", "sdConfigured"].includes(key),
    ) ||
    (data.sdConfigured !== undefined &&
      typeof data.sdConfigured !== "boolean") ||
    (data.sdConfigured === false && data.selected === sdCode) ||
    typeof data.selected !== "string" ||
    !Array.isArray(data.profiles) ||
    data.profiles.length > 100
  )
    throw Error("图片模型配置无效");
  const codes = new Set<string>();
  for (const p of data.profiles) {
    if (
      !p ||
      (p.ewCreated !== undefined &&
        (typeof p.ewCreated !== "string" ||
          p.ewCreated.length > 40 ||
          !Number.isFinite(Date.parse(p.ewCreated)))) ||
      (p.ewId !== undefined && (!Number.isSafeInteger(p.ewId) || !p.ewId)) ||
      typeof p.code !== "string" ||
      !imageTarget(p.code) ||
      codes.has(p.code) ||
      typeof p.name !== "string" ||
      !p.name.trim() ||
      p.name.length > 80 ||
      /[\u0000-\u001f]/.test(p.name) ||
      typeof p.enabled !== "boolean" ||
      Object.keys(p).some(
        (k) => !["code", "name", "enabled", "ewId", "ewCreated"].includes(k),
      )
    )
      throw Error("请核对模型名称和代码，代码须唯一且不含网址");
    codes.add(p.code);
  }
  if (
    !codes.has(sdCode) ||
    (data.selected &&
      !(deviceCatalog && remoteImageTarget(data.selected) && !codes.has(data.selected)) &&
      !data.profiles.some((p) => p.code === data.selected && p.enabled))
  )
    throw Error("所选图片模型不可用");
  return data;
}
export function imageListUrl(code: string) {
  const target = imageTarget(code);
  if (!target || code === sdCode) return "";
  return target.url.replace(/\/images\/generations$/, "/models");
}
