import { imageListUrl, imageTarget, sdCode } from "../core/imageModels.ts";
import {
  artistImageLimit,
  decodeArtistImage,
  encodeArtistImage,
} from "../core/artistImage.ts";
import type { Authorization } from "../core/providers.ts";
import type { ArtistScene } from "../core/artist.ts";

type Options = {
  scene: ArtistScene;
  negativePrompt?: string;
  size?: string;
  quality?: string;
  signal?: AbortSignal;
  authorize?: Authorization;
};
type ImageReply = {
  error?: unknown;
  images?: unknown[];
  data?: { b64_json?: unknown; url?: unknown }[];
};
function contentType(raw: string) {
  if (raw.startsWith("/9j/")) return "image/jpeg";
  if (raw.startsWith("UklG")) return "image/webp";
  return "image/png";
}
function localSize(scene: ArtistScene, size?: string) {
  if (size) {
    const [w, h] = size.split("x").map(Number);
    if (
      /^\d+x\d+$/.test(size) &&
      w >= 256 &&
      h >= 256 &&
      w <= 1536 &&
      h <= 1536 &&
      w % 8 === 0 &&
      h % 8 === 0
    )
      return { width: w, height: h };
  }
  return scene === "world"
    ? { width: 1024, height: 768 }
    : { width: 512, height: 768 };
}
// A provider may return a short-lived URL instead of binary data. Never
// forward its key or accept a different origin, including via redirects.
async function download(
  value: unknown,
  endpoint: string,
  abort: AbortSignal,
  request: typeof fetch,
) {
  if (typeof value !== "string" || !value)
    throw Error("生图接口没有返回图片数据");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error("图片地址无效");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.origin !== new URL(endpoint).origin ||
    url.username ||
    url.password
  )
    throw Error("图片地址不属于当前服务，请使用返回 Base64 数据的模型");
  const reply = await request(url.href, {
    method: "GET",
    signal: abort,
    credentials: "omit",
    redirect: "error",
  });
  if (
    !reply.ok ||
    Number(reply.headers.get("content-length")) > artistImageLimit
  )
    throw Error("图片过大或下载失败");
  const type = (reply.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const bytes = new Uint8Array(await reply.arrayBuffer());
  abort.throwIfAborted();
  return encodeArtistImage(bytes, type);
}
export async function generateImage(
  code: string,
  prompt: string,
  options: Options,
  request = fetch,
) {
  const target = imageTarget(code);
  if (!target) throw Error("图片模型无效");
  const positive = prompt.trim(),
    negative = options.negativePrompt?.trim() || "";
  if (!positive || positive.length > 16000 || negative.length > 4000)
    throw Error("图片描述无效");
  const sd = code === sdCode;
  const body = JSON.stringify(
    sd
      ? {
          prompt: positive,
          ...(negative ? { negative_prompt: negative } : {}),
          ...localSize(options.scene, options.size),
          batch_size: 1,
          n_iter: 1,
          do_not_save_samples: true,
          do_not_save_grid: true,
        }
      : {
          model: target.model,
          prompt: positive + (negative ? "\n画面中不要出现：" + negative : ""),
          n: 1,
          response_format: "b64_json",
          ...(options.size ? { size: options.size } : {}),
          ...(options.quality ? { quality: options.quality } : {}),
        },
  );
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const signal = options.signal;
  signal?.throwIfAborted();
  if (target.provider) {
    if (!options.authorize) throw Error("云端模型未授权");
    const key = await options.authorize(code, body, signal, "image");
    signal?.throwIfAborted();
    if (typeof key !== "string" || !/^[!-~]{1,4096}$/.test(key))
      throw Error("无效的 API Key");
    headers.Authorization = "Bearer " + key;
  }
  const controller = new AbortController(),
    stop = () => controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, 300000);
  try {
    const response = await request(target.url, {
      method: "POST",
      body,
      headers,
      redirect: "error",
      signal: controller.signal,
    });
    if (
      !response.ok ||
      Number(response.headers.get("content-length")) > 12000000
    )
      throw Error("图片生成失败或返回内容过大");
    const data = (await response.json()) as ImageReply;
    controller.signal.throwIfAborted();
    if (!data || data.error) throw Error("图片生成失败，请检查模型或描述");
    const item = data.data?.[0],
      raw = sd ? data.images?.[0] : item?.b64_json;
    if (!raw && !sd)
      return await download(item?.url, target.url, controller.signal, request);
    if (typeof raw !== "string") throw Error("生图接口没有返回图片数据");
    const value = raw.startsWith("data:")
      ? raw
      : "data:" + contentType(raw) + ";base64," + raw;
    decodeArtistImage(value);
    return value;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export async function listImageModels(
  code: string,
  signal: AbortSignal,
  authorize?: Authorization,
  request = fetch,
) {
  const target = imageTarget(code);
  const url = imageListUrl(code);
  if (!url || !target) throw Error("无效的模型列表地址");
  const headers: Record<string, string> = {};
  signal.throwIfAborted();
  let credential:string|undefined;
  if (target.provider) {
    if (!authorize) throw Error("云端模型未授权");
    const key = await authorize(
      code,
      JSON.stringify({ method: "GET" }),
      signal,
      "imageModels",
    );
    signal.throwIfAborted();
    if (typeof key !== "string" || !/^[!-~]{1,4096}$/.test(key))
      throw Error("无效的 API Key");
    credential=key;
    headers.Authorization = "Bearer " + key;
  }
  const controller = new AbortController(),
    stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, 15000);
  try {
    const response = await request(url, {
      method: "GET",
      headers,
      signal: controller.signal,
      redirect: "error",
    });
    if (!response.ok) throw Error("模型列表获取失败");
    const raw = (await response.json()) as { data?: { id?: string }[] };
    controller.signal.throwIfAborted();
    if (!Array.isArray(raw?.data)) throw Error("模型列表格式无效");
    return [
      ...new Set(
        raw.data
          .map((x) => x?.id)
          .filter(
            (name): name is string =>
              typeof name === "string" && (!credential||!name.includes(credential))&& !!imageTarget("[v1] " + name),
          ),
      ),
    ].sort();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
