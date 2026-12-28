// NSH readFile and writeFile limits are bytes, not JS string lengths.
export const readLimit = 64 * 1024 * 1024;
export const writeLimit = 8 * 1024 * 1024;

export class LibraryCapacity extends Error {
  constructor(bytes: number) {
    super("保存失败，整库 " + bytes + " 字节，超过可读取上限 " + readLimit +
      " 字节。请保留当前窗口，先备份再精简书库。");
  }
}

export function checkLibrarySize(raw: string) {
  if (raw.length <= readLimit / 3) return;
  // Count the actual serialized record, including JSON escaping. Avoid a
  // second full-size allocation or splitting a surrogate pair across chunks.
  let bytes = 0;
  const encoder = new TextEncoder();
  for (let start = 0; start < raw.length;) {
    let end = Math.min(start + 262144, raw.length);
    if (end < raw.length && /[\ud800-\udbff]/.test(raw[end - 1])) end--;
    bytes += encoder.encode(raw.slice(start, end)).byteLength;
    start = end;
  }
  if (bytes > readLimit) throw new LibraryCapacity(bytes);
}
