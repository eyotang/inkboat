// Validate local image headers before passing any imported URL to the native
// image host. External paths, HTTP URLs and SVG are never preview sources.
export const artistImageLimit = 8 * 1024 * 1024;
function requireImage(ok: unknown): asserts ok {
  if (!ok) throw Error("图片数据无效，请使用 PNG、JPEG 或 WebP");
}
function size(bytes: number, limit = artistImageLimit) {
  if (bytes > limit) throw Error("图片超过 " + limit / 1048576 + " MiB");
  requireImage(bytes >= 24);
}
function validDimensions(w: number, h: number) {
  requireImage(w > 0 && h > 0 && w * h <= 36000000 && w <= 16384 && h <= 16384);
}
function jpeg(bytes: Uint8Array, view: DataView) {
  requireImage(
    view.getUint16(0) === 0xffd8 && view.getUint16(bytes.length - 2) === 0xffd9,
  );
  for (let i = 2; i + 3 < bytes.length; ) {
    requireImage(bytes[i++] === 0xff);
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    requireImage(marker !== 0xda && i + 2 <= bytes.length);
    const n = view.getUint16(i);
    requireImage(n >= 2 && i + n <= bytes.length);
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      requireImage(n >= 8);
      validDimensions(view.getUint16(i + 5), view.getUint16(i + 3));
      return;
    }
    i += n;
  }
  throw Error("JPEG 尺寸异常");
}
function webp(bytes: Uint8Array, view: DataView) {
  const tag = (n: number) => String.fromCharCode(...bytes.subarray(n, n + 4));
  requireImage(
    tag(0) === "RIFF" &&
      tag(8) === "WEBP" &&
      bytes.length === view.getUint32(4, true) + 8 &&
      view.getUint32(16, true) + 20 <= bytes.length,
  );
  const type = tag(12);
  if (type === "VP8L") {
    requireImage(bytes.length >= 25 && bytes[20] === 0x2f);
    const bits = view.getUint32(21, true);
    return validDimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  requireImage(bytes.length >= 30);
  if (type === "VP8X") {
    const u24 = (n: number) => view.getUint16(n, true) + bytes[n + 2] * 65536;
    return validDimensions(1 + u24(24), 1 + u24(27));
  }
  requireImage(
    type === "VP8 " &&
      bytes[23] === 0x9d &&
      bytes[24] === 1 &&
      bytes[25] === 0x2a,
  );
  validDimensions(
    view.getUint16(26, true) & 0x3fff,
    view.getUint16(28, true) & 0x3fff,
  );
}
function inspect(bytes: Uint8Array, mime: string, limit: number) {
  size(bytes.length, limit);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/jpeg") return jpeg(bytes, view);
  if (mime === "image/webp") return webp(bytes, view);
  requireImage(
    mime === "image/png" &&
      bytes.length >= 45 &&
      view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 &&
      view.getUint32(12) === 0x49484452 &&
      view.getUint32(bytes.length - 8) === 0x49454e44,
  );
  validDimensions(view.getUint32(16), view.getUint32(20));
}
export const skinImageLimit = 10 * 1024 * 1024;
export function encodeSkin(bytes: Uint8Array) {
  const mime =
    bytes[0] === 255
      ? "image/jpeg"
      : bytes[0] === 137
        ? "image/png"
        : "image/webp";
  return encode(bytes, mime, skinImageLimit);
}
export function encodeArtistImage(bytes: Uint8Array, mime: string) {
  return encode(bytes, mime, artistImageLimit);
}
function encode(bytes: Uint8Array, mime: string, limit: number) {
  inspect(bytes, mime, limit);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:" + mime + ";base64," + btoa(raw);
}
export function decodeArtistImage(url: string) {
  return decode(url, artistImageLimit);
}
export function decodeSkinImage(url: string) {
  return decode(url, skinImageLimit);
}
function decode(url: string, limit: number) {
  requireImage(typeof url === "string");
  const header = /^data:image\/(png|jpeg|webp);base64,/.exec(url);
  requireImage(header);
  const raw = url.slice(header[0].length),
    mime = "image/" + header[1];
  size(
    (raw.length / 4) * 3 - (raw.endsWith("==") ? 2 : raw.endsWith("=") ? 1 : 0),
    limit,
  );
  requireImage(raw.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(raw));
  const binary = atob(raw),
    bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  inspect(bytes, mime, limit);
  return { bytes, mime, extension: header[1] === "jpeg" ? "jpg" : header[1] };
}
