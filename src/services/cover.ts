import { localCover } from "../core/catalog.ts";
import { sizes, coverSize, type CoverSize } from "../core/cover.ts";
export async function generateCover(
  prompt: string,
  size: CoverSize | typeof fetch = sizes[0],
  options:
    | typeof fetch
    | { negativePrompt?: string; signal?: AbortSignal } = fetch,
  request = fetch,
) {
  if (typeof options === "function") request = options;
  const { negativePrompt, signal } =
    typeof options === "function" ? {} : options;
  if (
    negativePrompt !== undefined &&
    (typeof negativePrompt !== "string" || negativePrompt.length > 500)
  )
    throw Error("反向描述无效");
  if (!prompt.trim() || prompt.length > 2000) throw Error("描述无效");
  if (typeof size === "function") {
    request = size;
    size = sizes[0];
  }
  const [width, height] = size;
  if (!coverSize(width, height)) throw Error("尺寸无效");
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) throw Error("已取消封面生成");
  signal?.addEventListener("abort", stop);
  const timer = setTimeout(stop, 180000);
  try {
    const res = await request("http://127.0.0.1:7860/sdapi/v1/txt2img", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        ...(negativePrompt ? { negative_prompt: negativePrompt } : {}),
        width,
        height,
        batch_size: 1,
        n_iter: 1,
        do_not_save_samples: true,
        do_not_save_grid: true,
      }),
    });
    if (!res.ok) throw Error("生成失败");
    const raw = ((await res.json()) as { images?: unknown[] })?.images?.[0];
    if (
      typeof raw !== "string" ||
      raw.length > 2796204 ||
      !/^([a-zA-Z0-9+/]+={0,2})$/.test(raw)
    )
      throw Error("响应无效");
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    return localCover(bytes);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
