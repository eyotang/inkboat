import type { Disk } from "./ports.ts";
import { encodeSkin, decodeSkinImage } from "../core/artistImage.ts";

// The global wallpaper belongs to this installation. Never put its bytes
// in the manuscript JSON or rewrite them on each chapter autosave.
export function localSkin(disk: Disk) {
  const path = disk.dataDir + "/custom-skin.bin";
  const key = "appearance.customSkin";
  function archivedPath(id: string) {
    if (!disk.dataDir || !/^[a-f0-9]{64}$/.test(id))
      throw Error("背景文件编号异常");
    return disk.dataDir + "/custom-skin-" + id + ".bin";
  }
  // Restores must never replace a file still referenced by the old library.
  async function stage(source: string) {
    const { bytes } = decodeSkinImage(source);
    const id = disk.fingerprintBytes(bytes);
    await disk.atomic(archivedPath(id), bytes);
    await read(id);
    return id;
  }
  async function read(id?: string) {
    if (id) {
      const bytes = await disk.readBytes(archivedPath(id));
      if (disk.fingerprintBytes(bytes) !== id) throw Error("背景文件校验失败");
      return encodeSkin(bytes);
    }
    if (!disk.dataDir) {
      const source = await disk.storage.getItem(key);
      if (!source) return null;
      decodeSkinImage(source);
      return source;
    }
    try {
      const bytes = await disk.readBytes(path);
      return bytes?.length ? encodeSkin(bytes) : null;
    } catch (error) {
      if ((error as { code?: string })?.code === "ENOENT") return null;
      throw error;
    }
  }
  async function write(
    bytes: Uint8Array,
    accept: (url: string) => Promise<void>,
    active: () => boolean,
  ) {
    const source = encodeSkin(bytes);
    await accept(source);
    if (!active()) return null;
    if (disk.dataDir) await disk.atomic(path, bytes);
    else await disk.storage.setItem(key, source);
    return source;
  }
  async function clear() {
    if (disk.dataDir) await disk.atomic(path, new Uint8Array());
    else await disk.storage.removeItem(key);
  }
  return { read, write, clear, stage };
}
