import type { Desktop } from "./ports.ts";
import { mediaURL, parseMedia, validMedia, type SparkMedia } from "../core/sparkMedia.ts";

type SparkDisk = Pick<Desktop,
  "dataDir" | "readBytes" | "fingerprintBytes" | "storage" | "atomic" | "readText" | "reveal"
>;
export function sparkStore(disk: SparkDisk) {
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
    if (disk.dataDir) await disk.atomic(file(m.id), bytes);
    else await disk.storage.setItem("spark." + m.id, url);
    await read(m);
    return m;
  }
  async function exportFile(raw: string, suffix: "inknote" | "html") {
    if (!disk.dataDir) throw Error("缺少文件目录");
    const path = disk.dataDir + "/spark-" + crypto.randomUUID() + "." + suffix;
    await disk.atomic(path, raw);
    if (await disk.readText(path) !== raw) throw Error("导出回读失败");
    await disk.reveal(path);
  }
  return { read, put, exportFile };
}
