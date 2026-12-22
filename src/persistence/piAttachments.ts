import type { Desktop } from "./ports.ts";
import {
  readAttachments,
  validScope,
  type AttachmentRecord,
  type AttachmentScope,
} from "../core/attachments.ts";

// Keep the unabridged text in one atomic per-conversation record. An
// interrupted import never exposes a partial chapter set. Do not derive
// filesystem names from the model, a picked file, or a thread label.
export function attachmentStore(disk: Desktop, s: AttachmentScope) {
  if (!validScope(s)) throw Error("会话附件归属无效");
  const folder = disk.dataDir + "/pi-agent/attachments";
  const path = folder + "/" + s.key + ".json";
  const name = "pi.attachments.v1." + s.key;
  let version: string | null | undefined;
  const stamp = (raw: string | null) =>
    raw === null ? null : disk.fingerprint(raw);
  async function read() {
    if (!disk.dataDir) return disk.storage.getItem(name);
    try {
      return (await disk.readText(path)) ?? null;
    } catch (error) {
      if ((error as { code?: string })?.code === "ENOENT") return null;
      throw error;
    }
  }
  async function load() {
    const raw = await read();
    const rows = readAttachments(raw, s);
    version = stamp(raw);
    return rows;
  }
  let writing = false;
  async function save(files: AttachmentRecord[], active: () => boolean) {
    if (writing || version === undefined) throw Error("请先读取会话附件");
    writing = true;
    try {
      const raw =
        files.length || disk.dataDir
          ? JSON.stringify({ version: 1, ...s, files })
          : null;
      readAttachments(raw, s);
      if (disk.dataDir) await disk.ensureDirectory(folder);
      if (stamp(await read()) !== version || !active())
        throw Error("附件已变化，请重新核对");
      if (disk.dataDir) await disk.atomic(path, raw!);
      else if (raw === null) await disk.storage.removeItem(name);
      else await disk.storage.setItem(name, raw);
      if ((await read()) !== raw) throw Error("附件保存未确认，请重新读取");
      version = stamp(raw);
    } finally {
      writing = false;
    }
  }
  return { load, save };
}
