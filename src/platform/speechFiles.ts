import { lstat, readFile, readdir, unlink, writeFile } from "fs/promises";
import type { SpeechAudio } from "../core/speech.ts";
import { mediaLimit, voice } from "../core/sparkMedia.ts";

// Old builds used this exact private, random filename without a lease.
const clip =
  /^speech-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(mp3|wav)$/;
const day = 24 * 60 * 60 * 1000;
const marker = "inkboat-speech-v1";
const active = new Set<string>();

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

// Multi-hour playback cannot be identified by the audio file's mtime alone.
// Short clips need no sidecar. Refresh a small heartbeat for long players.
export async function writeSpeech(root: string, audio: SpeechAudio) {
  const path = root + "/speech-" + crypto.randomUUID() + "." + audio.format;
  if ((await statFile(path)) || (await statFile(path + ".live")))
    throw Error("occupied");
  await writeFile(path, audio.bytes);
  const original = await statFile(path);
  if (!original) throw Error("missing clip");
  active.add(path);
  let updating: Promise<void> | undefined;
  const beat = setInterval(
    () => {
      if (updating) return;
      updating = lease(path)
        .then(() => writeFile(path + ".live", marker))
        .catch(() => {})
        .finally(() => {
          updating = undefined;
        });
    },
    5 * 60 * 1000,
  );
  async function release() {
    clearInterval(beat);
    await updating;
    active.delete(path);
    const file = await statFile(path).catch(() => null);
    if (
      file &&
      file.mtimeMs === original?.mtimeMs &&
      file.birthtimeMs === original.birthtimeMs &&
      file.size === original.size
    )
      await unlink(path).catch(() => {});
    if (await lease(path).catch(() => null))
      await unlink(path + ".live").catch(() => {});
  }
  return { path, release };
}

export async function sweepSpeech(root: string, now = Date.now()) {
  if (!root || !(await lstat(root).catch(() => null))?.isDirectory()) return;
  const cutoff = now - day;
  for (const name of await readdir(root).catch(() => [])) {
    const match = clip.exec(name);
    if (!match) continue;
    const path = root + "/" + name;
    try {
      if (active.has(path)) continue;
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
      // User text, original spark-*.bin attachments and unknown formats
      // must never be swept, even in the private application directory.
      if (voice(await readFile(path)).format !== match[1]) continue;
      const last = await statFile(path);
      if (
        !last ||
        last.mtimeMs !== first.mtimeMs ||
        last.size !== first.size ||
        last.birthtimeMs !== first.birthtimeMs
      )
        continue;
      if ((await lease(path))?.mtimeMs !== lock?.mtimeMs || active.has(path))
        continue;
      await unlink(path);
      if (lock && (await lease(path))?.mtimeMs === lock.mtimeMs)
        await unlink(path + ".live");
    } catch {
      /* Skip changed, inaccessible and unfamiliar entries. */
    }
  }
}
