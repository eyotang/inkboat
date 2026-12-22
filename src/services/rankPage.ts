export type RankingRequest = typeof fetch | AbortSignal;
// Keep the original deadline as well as the active conversation's cancellation.
export async function rankingRequest<T>(
  request: RankingRequest,
  read: (send: typeof fetch, signal: AbortSignal) => Promise<T>,
) {
  if (typeof request === "function")
    return read(request, AbortSignal.timeout(12000));
  if (request.aborted) throw Error("榜单请求已取消");
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, 12000);
  request.addEventListener("abort", stop);
  try {
    return await read(fetch, controller.signal);
  } finally {
    clearTimeout(timer);
    request.removeEventListener("abort", stop);
  }
}
// Callers construct the complete URL from their fixed source lists.
export async function readRankPage(url: string, input: RankingRequest) {
  return rankingRequest(input, async (request, signal) => {
    const response = await request(url, {
      method: "GET",
      redirect: "error",
      headers: {
        Accept: "text/html",
        "Accept-Language": "zh-CN,zh;q=0.9",
        Referer: new URL(url).origin + "/",
      },
      signal,
    });
    if (!response.ok || !response.body) throw Error("榜单读取失败");
    const reader = response.body.getReader(),
      decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      html = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4 * 1024 * 1024) throw Error("榜单页面过大");
        html += decoder.decode(value, { stream: true });
      }
      return html + decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  });
}
