import type { Desktop } from "./ports.ts";
import { externalFolder } from "../core/folders.ts";

// Only the rotating and incremental backup services receive this adapter.
// No other file operations accept native folder handles.
export function backupDisk(disk: Desktop): Desktop {
  const native = disk.backupFolder;
  const grant = (path: string) => {
    if (!native || !externalFolder(path)) throw Error("请重新选择备份目录");
    return { native, id: path.slice(1) };
  };
  const file = (path: string) => {
    const [folder, name, ...rest] = path.split("/");
    if (!name || rest.length) throw Error("备份文件名异常");
    return { ...grant(folder), name };
  };
  return {
    ...disk,
    async ensureDirectory(path) {
      if (!path.startsWith("@")) return disk.ensureDirectory(path);
      // Only prepare() in settings is allowed to create a managed directory.
      // The native operation itself opens and checks its identity on every IO.
      grant(path);
    },
    async archiveEntries(path) {
      if (!path.startsWith("@")) return disk.archiveEntries(path);
      const { native, id } = grant(path);
      return JSON.parse(await native.entries(id));
    },
    async readText(path) {
      if (!path.startsWith("@")) return disk.readText(path);
      const { native, id, name } = file(path);
      return native.read(id, name);
    },
    async atomic(path, raw) {
      if (!path.startsWith("@")) return disk.atomic(path, raw);
      const { native, id, name } = file(path);
      if (typeof raw !== "string") throw Error("仅支持书库备份");
      await native.write(id, name, raw);
    },
    async reveal(path) {
      if (!path.startsWith("@")) return disk.reveal(path);
      const { native, id } = grant(path);
      await native.reveal(id);
    },
  };
}

// Reselecting a directory (or opening it on another Mac) yields a new
// handle. Fill a gap first, then replace the oldest in-range slot.
export async function rotationSlot(
  disk: Desktop,
  folder: string,
  key: string,
  copies: number,
  incremental: boolean,
) {
  const saved = await disk.storage.getItem(key);
  const cursor = Number(saved);
  if (saved !== null && Number.isSafeInteger(cursor) && cursor >= 0)
    return cursor % copies;
  if (!externalFolder(folder)) return 0;
  const used = (await disk.archiveEntries(folder)).filter(
    (r) => !!r.incremental === incremental && r.slot >= 1 && r.slot <= copies,
  );
  for (let slot = 1; slot <= copies; slot++)
    if (!used.some((r) => r.slot === slot)) return slot - 1;
  return used.reduce((a, b) => (a.time <= b.time ? a : b)).slot - 1;
}
