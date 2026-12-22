import {
  speechProviders,speechEndpoint,
  speechError,
  validSecrets,
  maxSpeechBytes,
  type Synthesize,
  type SpeechAudio,
  type SpeechSecrets,
} from "../core/speech.ts";
import { tencentHeaders, xfyunUrl, encode } from "./speechSigning.ts";

function decode(value: unknown) {
  if (
    !value ||
    typeof value !== "string" ||
    value.length > Math.ceil(maxSpeechBytes / 3) * 4
  )
    throw Error();
  const text = atob(value),
    bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
function audio(bytes: Uint8Array, format: SpeechAudio["format"]): SpeechAudio {
  const tag = (i: number, n: number) =>
    String.fromCharCode(...bytes.slice(i, i + n));
  if (bytes.length < 4 || bytes.length > maxSpeechBytes) throw Error();
  if (
    format === "mp3"
      ? tag(0, 3) !== "ID3" && !(bytes[0] === 255 && (bytes[1] & 224) === 224)
      : tag(0, 4) !== "RIFF" || tag(8, 4) !== "WAVE"
  )
    throw Error();
  return { bytes, format };
}
async function responseAudio(
  response: Response,
  format: SpeechAudio["format"],
) {
  if (
    !response.ok ||
    /json|text\//i.test(response.headers.get("content-type") ?? "") ||
    Number(response.headers.get("content-length")) > maxSpeechBytes
  )
    throw Error();
  return audio(new Uint8Array(await response.arrayBuffer()), format);
}
async function xfyun(
  text: string,
  voice: string,
  keys: SpeechSecrets,
  signal: AbortSignal,
) {
  const url = await xfyunUrl(
    speechProviders.xfyun.url,
    keys.apiKey!,
    keys.secretKey!,
  );
  signal.throwIfAborted();
  return new Promise<SpeechAudio>((resolve, reject) => {
    const socket = new WebSocket(url);
    const parts: Uint8Array[] = [];
    let total = 0,
      done = false;
    function finish(result?: SpeechAudio) {
      if (done) return;
      done = true;
      signal.removeEventListener("abort", cancel);
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close(1000);
      } catch {}
      if (result) resolve(result);
      else reject(Error());
    }
    function cancel() {
      finish();
    }
    signal.addEventListener("abort", cancel, { once: true });
    socket.onopen = () => {
      try {
        if (signal.aborted || done) return cancel();
        socket.send(
          JSON.stringify({
            common: { app_id: keys.appId },
            business: {
              aue: "lame",
              sfl: 1,
              auf: "audio/L16;rate=16000",
              vcn: voice,
              speed: 50,
              pitch: 50,
              volume: 50,
              tte: "UTF8",
            },
            data: { status: 2, text: encode(new TextEncoder().encode(text)) },
          }),
        );
      } catch {
        cancel();
      }
    };
    socket.onmessage = (event) => {
      try {
        const frame = JSON.parse(String(event.data));
        if (frame.code !== 0 || ![0, 1, 2].includes(frame.data?.status))
          throw Error();
        if (frame.data.audio) {
          const bytes = decode(frame.data.audio);
          total += bytes.length;
          if (total > maxSpeechBytes) throw Error();
          parts.push(bytes);
        }
        if (frame.data.status === 2) {
          let offset = 0;
          const buffer = new Uint8Array(total);
          for (const part of parts) {
            buffer.set(part, offset);
            offset += part.length;
          }
          finish(audio(buffer, "mp3"));
        }
      } catch {
        cancel();
      }
    };
    socket.onerror = cancel;
    socket.onclose = cancel;
  });
}
export const synthesize: Synthesize = async (profile, text, keys, signal) => {
  const issue = speechError(profile);
  if (issue) throw Error(issue);
  const { provider, model, voice, format } = profile;
  if (!validSecrets(provider, keys) || !text.trim() || text.length > 120)
    throw Error("请核对语音凭据与片段");
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", stop, { once: true });
  const timeout = setTimeout(stop, (profile.timeoutSeconds??60)*1000);
  const endpoint = speechEndpoint(profile);
  const options = { signal: controller.signal, redirect: "error" as const };
  try {
    if (provider === "xfyun")
      return await xfyun(text, voice, keys, controller.signal);
    if (provider === "tencent") {
      const body = JSON.stringify({
        ModelType: 1,
        PrimaryLanguage: 1,
        SampleRate: 16000,
        Text: text,
        SessionId: crypto.randomUUID(),
        VoiceType: Number(voice),
        Codec: format,
        Speed: 0,
      });
      const headers = await tencentHeaders(
        body,
        keys.secretId!,
        keys.secretKey!,
      );
      controller.signal.throwIfAborted();
      const response = await fetch(endpoint, {
        ...options,
        method: "POST",
        headers,
        body,
      });
      if (!response.ok) throw Error();
      const result = (await response.json()) as {
        Response?: { Error?: unknown; Audio?: unknown };
      };
      if (result?.Response?.Error) throw Error();
      return audio(decode(result?.Response?.Audio), format);
    }
    const body = JSON.stringify(
      provider === "aliyun"
        ? { model, input: { language_type: "Chinese", text, voice } }
        : { model, input: text, voice, response_format: format, speed: 1 },
    );
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + keys.apiKey,
    };
    const response = await fetch(endpoint, {
      ...options,
      method: "POST",
      headers,
      body,
    });
    if (provider === "openai") return await responseAudio(response, format);
    if (!response.ok) throw Error();
    const result = (await response.json()) as {
      code?: unknown;
      output?: { audio?: { data?: string; url?: string } };
    };
    if (result.code || !result.output?.audio) throw Error();
    const file = result.output.audio;
    if (file.data) return audio(decode(file.data), format);
    if (!file.url || profile.region==="singapore") throw Error();
    // The Beijing service may return an HTTP OSS link. Permit just the
    // expected bucket over HTTPS and never forward a bearer header there.
    const url = new URL(file.url);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.host !== "dashscope-result-bj.oss-cn-beijing.aliyuncs.com" ||
      url.username ||
      url.password ||
      url.hash
    )
      throw Error();
    url.protocol = "https:";
    controller.signal.throwIfAborted();
    return await responseAudio(await fetch(url.href, options), format);
  } catch {
    signal.throwIfAborted();
    throw Error(
      controller.signal.aborted
        ? "语音合成超时"
        : "语音合成失败，请检查密钥、音色和服务额度",
    );
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
  }
};
