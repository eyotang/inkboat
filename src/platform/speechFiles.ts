import { lstat, readFile, readdir } from "fs/promises";
import { mediaLimit, voice } from "../core/sparkMedia.ts";

// Old builds used this exact private, random filename without a lease.
const clip =
  /^speech-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(mp3|wav)$/;
const day = 24 * 60 * 60 * 1000;
const marker = "inkboat-speech-v1";

async function statFile(path: string) {
  try {
    const file = await lstat(path);
    if (!file.isFile() || file.isSymbolicLink()) throw Error("unexpected file");
    return file;
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  }
}
async function lease(path: string) {
  const info = await statFile(path + ".live");
  if (
    info &&
    (info.size !== marker.length ||
      (await readFile(path + ".live", "utf8")) !== marker)
  )
    throw Error("unknown lease");
  return info;
}

// Older builds left no reliable owner token. NSH unlink takes only a name:
// even a matching file can be replaced between the final lstat and unlink.
// Keep the existing eligibility checks for a read-only privacy notice.
export async function legacyCopies(root: string, now = Date.now()) {
  if (!root || !(await lstat(root).catch(e => {
    if (e.code === "ENOENT") return null;
    throw e;
  }))?.isDirectory()) return false;
  let unknown = false;
  const cutoff = now - day;
  for (const name of await readdir(root)) {
    const match = clip.exec(name);
    if (!match) continue;
    const path = root + "/" + name;
    try {
      const first = await statFile(path);
      if (
        !first ||
        !(first.mtimeMs > 0 && first.mtimeMs < cutoff) ||
        first.size < 32 ||
        first.size > mediaLimit
      )
        continue;
      const lock = await lease(path);
      if (lock && !(lock.mtimeMs > 0 && lock.mtimeMs < cutoff)) continue;
      // Limit notices to recognized legacy media. Never act on the name.
      if (voice(await readFile(path)).format !== match[1]) continue;
      const last = await statFile(path);
      if (
        !last ||
        last.mtimeMs !== first.mtimeMs ||
        last.size !== first.size ||
        last.birthtimeMs !== first.birthtimeMs
      )
        continue;
      if ((await lease(path))?.mtimeMs === lock?.mtimeMs) return true;
    } catch {
      unknown = true;
    }
  }
  return unknown ? undefined : false;
}
