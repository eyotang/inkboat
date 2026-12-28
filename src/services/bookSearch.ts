import { parseMetadata, queryURL, type BookQuery } from "../core/bookSearch.ts";
import { bundledVersion } from "../core/release.ts";

export async function searchBooks(
  query: BookQuery,
  page: number,
  signal: AbortSignal,
  send = fetch,
) {
  if (signal.aborted) throw Error("cancelled");
  // Native fetch and body streams may settle after the UI's timeout.
  let stop!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(Error("cancelled"));
  });
  signal.addEventListener("abort", stop, { once: true });
  try {
    return await Promise.race([
      readMetadata(query, page, signal, send),
      cancelled,
    ]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

async function readMetadata(
  query: BookQuery,
  page: number,
  signal: AbortSignal,
  send: typeof fetch,
) {
  const response = await send(queryURL(query, page), {
    method: "GET",
    redirect: "error",
    signal,
    headers: {
      Accept: "application/json",
      "User-Agent":
        "InkBoat/" + bundledVersion + " (+https://github.com/eyotang/inkboat)",
    },
  });
  if (signal.aborted) {
    void response.body?.cancel().catch(() => {});
    throw Error("cancelled");
  }
  if (response.status === 429) throw Error("rate");
  if (!response.ok || !response.body) throw Error("source");
  const reader = response.body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  const stop = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  let raw = "",
    size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw Error("cancelled");
      if (done) break;
      size += value.length;
      if (size > 512 * 1024) throw Error("size");
      raw += decoder.decode(value, { stream: true });
    }
    return parseMetadata(JSON.parse(raw + decoder.decode()));
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
