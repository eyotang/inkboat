import { localCover } from "../core/catalog.ts";
export async function generateCover(prompt: string, request = fetch) {
  if (!prompt.trim() || prompt.length > 2000) throw Error("描述无效");
  const res = await request("http://127.0.0.1:7860/sdapi/v1/txt2img", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(180000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      width: 512,
      height: 768,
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
}
