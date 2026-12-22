import type { Desktop } from "./ports.ts";
import {
  readResourceStore,
  type WritingResourceRecord,
} from "../core/piResources.ts";

// Resource history belongs to this author on this device. It is independent
// of the active manuscript and never enters a single-book exchange.
export function resourceStore(disk: Desktop) {
  const key = "pi.resources.v1";
  const file = disk.dataDir + "/pi-writing-resources.json";
  let snapshot: string | null | undefined;
  async function read() {
    if (!disk.dataDir) return await disk.storage.getItem(key);
    try {
      return (await disk.readText(file)) ?? null;
    } catch (e) {
      if ((e as { code?: string }).code === "ENOENT") return null;
      throw e;
    }
  }
  async function load() {
    const raw = await read();
    const rows = readResourceStore(raw);
    snapshot = raw;
    return rows;
  }
  async function save(rows: WritingResourceRecord[]) {
    if (snapshot === undefined || snapshot !== (await read()))
      throw Error("写作资源已发生变化，请重新加载，原记录未覆盖");
    const raw = JSON.stringify(rows);
    if (disk.dataDir) await disk.atomic(file, raw);
    else await disk.storage.setItem(key, raw);
    if (raw !== (await read())) throw Error("写作资源保存未确认，请重新加载");
    snapshot = raw;
  }
  return { load, save };
}
