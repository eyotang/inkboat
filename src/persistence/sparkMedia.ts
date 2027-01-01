import type { Desktop } from "./ports.ts";
import { mediaURL, parseMedia, validMedia, type SparkMedia } from "../core/sparkMedia.ts";

type SparkDisk = Pick<Desktop,
  "dataDir" | "readBytes" | "fingerprintBytes" | "storage" | "atomic" | "readText" | "reveal" | "writeSpark"
>;
export class SparkVerificationError extends Error {}
export function sparkStore(disk: SparkDisk) {
  type Undo = (valid: () => boolean) => Promise<void>;
  const staged = new Map<string, Undo>();
  const file = (id: string) => disk.dataDir + "/spark-" + id + ".bin";
  async function read(m: SparkMedia) {
    if (!validMedia(m)) throw Error("附件编号异常");
    const bytes = disk.dataDir ? await disk.readBytes(file(m.id)) :
      parseMedia(await disk.storage.getItem("spark." + m.id) ?? "").bytes;
    if (disk.fingerprintBytes(bytes) !== m.id) throw Error("附件校验未通过");
    return bytes;
  }
  async function put(type: SparkMedia["type"], bytes: Uint8Array) {
    const url = mediaURL(type, bytes);
    const m = { type, id: disk.fingerprintBytes(bytes) };
    if (!validMedia(m)) throw Error("附件编号异常");
    const key = "spark." + m.id;
    if (staged.has(m.id)) {
      try {
        await read(m);
        return m;
      } catch {
        staged.delete(m.id);
      }
    }
    let undo: Undo | undefined;
    if (disk.dataDir) {
      if (disk.writeSpark) undo = await disk.writeSpark(m.id, bytes);
      else await disk.atomic(file(m.id), bytes);
    } else {
      const before = await disk.storage.getItem(key);
      if (before !== url) await disk.storage.setItem(key, url);
      if (before == null) undo = async valid => {
        if (valid()) await disk.storage.removeItem(key);
      };
    }
    try {
      await read(m);
    } catch {
      throw new SparkVerificationError("附件回读校验失败");
    }
    if (undo) staged.set(m.id, undo);
    return m;
  }
  async function discard(m: SparkMedia, valid: () => boolean) {
    const undo = staged.get(m.id);
    if (!undo || !valid()) return;
    await read(m);
    await undo(() => staged.get(m.id) === undo && valid());
    staged.delete(m.id);
  }
  async function exportFile(raw: string, suffix: "inknote" | "html") {
    if (!disk.dataDir) throw Error("缺少文件目录");
    const path = disk.dataDir + "/spark-" + crypto.randomUUID() + "." + suffix;
    await disk.atomic(path, raw);
    if (await disk.readText(path) !== raw) throw Error("导出回读失败");
    await disk.reveal(path);
  }
  return { read, put, exportFile, discard, confirm: () => staged.clear() };
}
