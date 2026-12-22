import QRCode from "../../vendor/qr.mjs";

export class QRInputError extends Error {}

// Byte mode in the bundled encoder uses one byte per JS character. Require
// printable ASCII so a malformed challenge cannot silently change on a phone.
export function qrMatrix(content: string): boolean[][] {
  if (typeof content !== "string" || !content)
    throw new QRInputError("暂无登录二维码");
  if (content.length > 512)
    throw new QRInputError("扫码内容过长，请刷新二维码");
  if (/[^\x21-\x7e]/.test(content))
    throw new QRInputError("扫码内容格式无效，请刷新二维码");
  const qr = new QRCode(0, 0); // Automatic version, error correction M.
  qr.addData(content);
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => qr.isDark(row, column)),
  );
}
