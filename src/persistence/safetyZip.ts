import { directory, externalFolder } from "../core/folders.ts";
import type { Desktop } from "./ports.ts";

export function safetyName(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("");
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(pad)
    .join("");
  return (
    "砚舟安全备份-" +
    day +
    "-" +
    time +
    "-" +
    String(date.getMilliseconds()).padStart(3, "0") +
    ".zip"
  );
}

export async function publishSafety(
  disk: Desktop,
  folder: string,
  bytes: Uint8Array,
) {
  const root = directory(disk.dataDir, folder);
  const label = externalFolder(root)
    ? disk.backupFolder?.label(root.slice(1))
    : root;
  if (!label) throw Error("备份目录不可用");
  const name = safetyName();
  if (disk.saveSafetyZip) await disk.saveSafetyZip(folder, name, bytes);
  else {
    if (externalFolder(root)) throw Error("备份目录不可用");
    await disk.ensureDirectory(root);
    const path = root + "/" + name;
    try {
      await disk.droppedSize(path);
      throw Error("安全备份已存在");
    } catch (error) {
      if ((error as { code?: string })?.code !== "ENOENT") throw error;
    }
    await disk.atomic(path, bytes);
    const saved = await disk.readBytes(path);
    if (saved.length !== bytes.length || saved.some((v, i) => v !== bytes[i]))
      throw Error("安全备份校验失败");
  }
  return label + "/" + name;
}
