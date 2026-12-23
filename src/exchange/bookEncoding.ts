import { pairs, starts } from "../../vendor/bookEncodingData.ts";

function decodePointer(pointer: number) {
  // The supplementary planes are contiguous. The gap and values beyond U+10FFFF are invalid.
  if (pointer >= 189000 && pointer <= 1237575)
    return String.fromCodePoint(0x10000 + pointer - 189000);
  if (pointer > 39419) throw Error();
  let first = 0,
    last = starts.length;
  while (first + 1 < last) {
    const mid = (first + last) >>> 1;
    if (starts[mid][0] <= pointer) first = mid;
    else last = mid;
  }
  const [base, unicode] = starts[first];
  return String.fromCharCode(unicode + pointer - base);
}

// NSH QuickJS provides UTF-8, UTF-16 and Windows-1252. Match the reference implementation's
// GB18030 fallback without a file conversion subprocess or additional rights.
export function decodeGb18030(data: Uint8Array) {
  const chunks: string[] = [];
  let text = "";
  try {
    for (let i = 0; i < data.length; ) {
      if (text.length >= 8192) {
        chunks.push(text);
        text = "";
      }
      const a = data[i++];
      if (a < 0x80) {
        text += String.fromCharCode(a);
        continue;
      }
      if (a === 0x80) {
        text += "€";
        continue;
      }
      if (a > 0xfe || i >= data.length) return null;
      const b = data[i++];
      if (b >= 0x40 && b <= 0xfe && b !== 0x7f) {
        text += pairs[a - 0x81][b - (b > 0x7f ? 0x41 : 0x40)];
        continue;
      }
      if (b < 0x30 || b > 0x39 || i + 2 > data.length) return null;
      const c = data[i++],
        d = data[i++];
      if (c < 0x81 || c > 0xfe || d < 0x30 || d > 0x39) return null;
      text += decodePointer(
        (((a - 0x81) * 10 + (b - 0x30)) * 126 + (c - 0x81)) * 10 + (d - 0x30),
      );
    }
    chunks.push(text);
    return chunks.join("");
  } catch {
    return null;
  }
}

function readable(text: string) {
  const chars = text.slice(0, 8000);
  return chars.length
    ? chars.replace(
        /[^\t\r\n\x20-\x7e\u2000-\u206f\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g,
        "",
      ).length / Array.from(chars).length
    : 0;
}

export function decodeBookBytes(data: Uint8Array, txt: boolean) {
  const read = (encoding: string) => {
    try {
      return new TextDecoder(encoding, { fatal: true })
        .decode(data)
        .replace(/^\uFEFF/, "");
    } catch {
      return null;
    }
  };
  const bom =
    data[0] === 255 && data[1] === 254
      ? "utf-16le"
      : data[0] === 254 && data[1] === 255
        ? "utf-16be"
        : data[0] === 239 && data[1] === 187 && data[2] === 191
          ? "utf-8"
          : "";
  let text = read(bom || "utf-8");
  if (txt && !bom) {
    if (text === null) text = read("gb18030") ?? decodeGb18030(data);
    if (data.length % 2 === 0 && (text === null || text.includes("\0"))) {
      for (const encoding of ["utf-16le", "utf-16be"]) {
        const candidate = read(encoding);
        if (
          candidate &&
          !candidate.includes("\0") &&
          readable(candidate) >= 0.9
        ) {
          text = candidate;
          break;
        }
      }
    }
  }
  if (text === null || text.includes("\uFFFD"))
    throw Error("文件编码不支持，请另存为 UTF-8");
  if (!txt) return text;
  const clean = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  if (
    !clean.trim() ||
    (text.includes("\0") &&
      (clean.length < text.length * 0.5 || readable(clean) < 0.6))
  )
    throw Error("请提供有效的 TXT 文本");
  return clean;
}
