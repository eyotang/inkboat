import type { Desktop } from "./ports.ts";
import { piFile } from "../core/piHistory.ts";

export class PiFileConflict extends Error {}

// File names are always validated UUIDs and never derived from a title.
// There is one queue per app. The preceding complete lines must match before
// an absent or lagging secondary file can be recovered from the book.
export function piHistoryStore(disk: Desktop) {
  const folder = disk.dataDir + "/pi-agent/sessions";
  let tail = Promise.resolve();
  function processFile(
    snapshot: ReturnType<typeof piFile>,
    action: "show" | "sync" | "remove",
  ) {
    const work = tail.then(async () => {
      const { session, raw } = snapshot;
      if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(session))
        throw Error();
      const key = "pi.session." + session,
        path = folder + "/" + session + ".jsonl";
      if (disk.dataDir) await disk.ensureDirectory(folder);
      async function read() {
        if (!disk.dataDir) return disk.storage.getItem(key);
        try {
          return (await disk.readText(path)) ?? null;
        } catch (e) {
          if ((e as { code?: string }).code === "ENOENT") return null;
          throw e;
        }
      }
      const stored = await read();
      if (action === "remove") {
        if (stored === null) return raw;
        if (stored !== raw) throw new PiFileConflict("会话文件已变化");
        if (!disk.dataDir) await disk.storage.removeItem(key);
        else if (disk.removePiFile) await disk.removePiFile(session, raw);
        else throw Error();
        if ((await read()) !== null) throw Error("会话文件未移除");
        return raw;
      }
      if (stored !== raw) {
        if (
          stored !== null &&
          (!stored.endsWith("\n") || !raw.startsWith(stored))
        )
          throw new PiFileConflict("会话文件与书库不一致，原文件已保留");
        if (disk.dataDir) await disk.atomic(path, raw);
        else await disk.storage.setItem(key, raw);
      }
      const checked = stored === raw ? stored : await read();
      if (checked !== raw) throw Error("会话文件回读不一致");
      if (action === "show" && disk.dataDir) await disk.reveal(path);
      return checked;
    });
    tail = work.then(
      () => {},
      () => {},
    );
    return work;
  }
  return {
    sync: (file: ReturnType<typeof piFile>, show = false) =>
      processFile(file, show ? "show" : "sync"),
    remove: (file: ReturnType<typeof piFile>) => processFile(file, "remove"),
  };
}
