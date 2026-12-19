import { decode } from "../core/library.ts";
import type { Disk } from "./ports.ts";
function paths(folder: string, slot: number) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= 100)
    throw Error("增量编号无效");
  return {
    manifest: folder + "/inkboat-inc-" + slot + ".json",
    block: (hash: string) => {
      if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))
        throw Error("增量块编号无效");
      return folder + "/inkboat-part-" + hash + ".json";
    },
  };
}
export async function saveIncrement(
  disk: Disk,
  folder: string,
  slot: number,
  raw: string,
) {
  const { manifest, block } = paths(folder, slot);
  const state = JSON.parse(raw);
  const seen = new Set<string>();
  let writes = 0;
  for (const book of state.books) {
    const ids: string[] = [];
    for (const chapter of book.chapters) {
      const text = JSON.stringify(chapter),
        key = disk.fingerprint(text);
      ids.push(key);
      if (seen.has(key)) continue;
      seen.add(key);
      const path = block(key);
      let previous: string | undefined;
      try {
        previous = await disk.readText(path);
      } catch {}
      if (previous === text) continue;
      if (previous !== undefined) throw Error("已有增量块损坏");
      await disk.atomic(path, text);
      if ((await disk.readText(path)) !== text) throw Error("增量块校验失败");
      writes++;
    }
    book.chapters = ids;
  }
  const payload = JSON.stringify({
    format: "inkboat-increment-1",
    state,
    hash: disk.fingerprint(raw),
  });
  const file = JSON.stringify({ payload, hash: disk.fingerprint(payload) });
  await disk.atomic(manifest, file);
  if ((await disk.readText(manifest)) !== file) throw Error("增量清单校验失败");
  return { writes, total: seen.size };
}
export async function loadIncrement(disk: Disk, folder: string, slot: number) {
  const { manifest, block } = paths(folder, slot);
  const { payload, hash } = JSON.parse(await disk.readText(manifest));
  if (typeof payload !== "string" || disk.fingerprint(payload) !== hash)
    throw Error("增量清单损坏");
  const pkg = JSON.parse(payload);
  if (pkg.format !== "inkboat-increment-1" || !Array.isArray(pkg.state?.books))
    throw Error("未知增量格式");
  for (const book of pkg.state.books) {
    if (!Array.isArray(book.chapters)) throw Error("章节列表损坏");
    for (let i = 0; i < book.chapters.length; i++) {
      const key = book.chapters[i],
        text = await disk.readText(block(key));
      if (disk.fingerprint(text) !== key) throw Error("增量内容损坏");
      book.chapters[i] = JSON.parse(text);
    }
  }
  const raw = JSON.stringify(pkg.state);
  if (disk.fingerprint(raw) !== pkg.hash) throw Error("还原失败");
  decode(raw);
  return raw;
}
