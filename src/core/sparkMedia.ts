import { encodeSkin, decodeSkinImage } from "./artistImage.ts";
import type { SpeechAudio } from "./speech.ts";

export type SparkMedia = { id: string; type: "图片" | "语音" };
export const mediaLimit = 4 * 1024 * 1024;
export const packetLimit = 6 * 1024 * 1024;
export function validMedia(m: SparkMedia) {
  return !!m && typeof m.id === "string" && /^[a-f0-9]{64}$/.test(m.id) &&
    (m.type === "图片" || m.type === "语音");
}

export function voice(bytes: Uint8Array): SpeechAudio {
  const tag = (at: number, s: string) => [...s].every((c,i) => bytes[at+i] === c.charCodeAt(0));
  if (bytes.length > mediaLimit || bytes.length < 32) throw Error("录音长度异常");
  if (tag(0, "RIFF") && tag(8, "WAVE")) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pcm = false;
    for (let i = 12; i + 8 <= bytes.length;) {
      const n = view.getUint32(i + 4, true);
      if (i + 8 + n > bytes.length) break;
      if (tag(i, "fmt ") && n >= 16)
        pcm = view.getUint16(i + 8, true) === 1 && [1,2].includes(view.getUint16(i + 10, true));
      if (pcm && n && tag(i, "data")) return { format:"wav", bytes };
      i += 8 + n + (n % 2);
    }
  } else {
    let i = 0;
    if (tag(0, "ID3"))
      i = 10 + bytes.subarray(6, 10).reduce((v, x) => v * 128 + x, 0);
    if (i + 4 < bytes.length && bytes[i] === 255 && (bytes[i+1] & 0xe6) === 0xe2 &&
        (bytes[i+2] & 12) !== 12 && (bytes[i+2] >> 4) !== 15)
      return { format:"mp3", bytes };
  }
  throw Error("请选择有效的 PCM WAV 或 MP3 录音");
}

export function mediaURL(type: SparkMedia["type"], bytes: Uint8Array) {
  if (!bytes.length || bytes.length > mediaLimit) throw Error("附件限 4 MiB");
  if (type === "图片") return encodeSkin(bytes);
  const format = voice(bytes).format;
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:audio/" + (format === "wav" ? "wav" : "mpeg") + ";base64," + btoa(raw);
}

export function parseMedia(url: string) {
  if (typeof url !== "string" || url.length > packetLimit) throw Error("附件异常");
  if (url.startsWith("data:image/")) {
    const { bytes } = decodeSkinImage(url);
    if (bytes.length > mediaLimit) throw Error("图片过大");
    return { type: "图片" as const, bytes };
  }
  const header = /^data:audio\/(wav|mpeg);base64,/.exec(url);
  if (!header) throw Error("不支持的录音");
  const raw = atob(url.slice(header[0].length));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  if (mediaURL("语音", bytes) !== url) throw Error("录音格式不符");
  return { type: "语音" as const, bytes };
}

// Preserve v1 for normal notes. An independent label requires an explicit
// field so it cannot change the text, formatting or the first inline hashtag.
export function validLabel(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 500 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
}
export function notePacket(content: string, media = "", tag = "") {
  if (!content.trim() || content.length > 500) throw Error("灵感限 1–500 字符");
  if (!tag) return JSON.stringify({ format: "inkboat-note/1", content, media });
  if (!validLabel(tag)) throw Error("独立标签格式不符");
  return JSON.stringify({ format: "inkboat-note/2", content, media, tag });
}
export function readPacket(raw: string) {
  if (raw.length > packetLimit) throw Error("灵感包过大");
  const row = JSON.parse(raw);
  const labeled = row?.format === "inkboat-note/2";
  if ((labeled ? !validLabel(row.tag) : row?.format !== "inkboat-note/1") ||
      Object.keys(row).length !== (labeled ? 4 : 3) ||
      typeof row.content !== "string" || typeof row.media !== "string")
    throw Error("灵感包格式不符");
  notePacket(row.content);
  return {
    content: row.content as string,
    tag: labeled ? row.tag as string : "",
    media: row.media ? parseMedia(row.media) : undefined,
  };
}
