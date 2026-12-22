import { lstat, rename } from "fs/promises";

async function inspect(path: string) {
  try {
    return await lstat(path);
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  }
}

// Keep tracked documents, pending edits and dated exports together. Never
// merge two existing workspaces or follow a link out of the app directory.
export async function migratePromptFolder(base: string) {
  if (!base) return;
  const current = base + "/砚舟提示词";
  if (await inspect(current)) return;
  const previous = base + "/砚舟提示词";
  const old = await inspect(previous);
  if (!old) return;
  if (!old.isDirectory()) throw Error("旧提示词目录异常");
  await rename(previous, current);
}
