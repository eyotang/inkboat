import {
  documentScene,
  promptPath,
  promptText,
  maxDocument,
  type PromptDocuments,
} from "../core/prompts/documents";
import {
  readdir,
  lstat,
  mkdir,
  readFile,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "fs/promises";
import process from "process";
import { scenes } from "../core/prompts/catalog";

// Only a built-in scene ID may address a working document. Stage the new
// bytes separately, then check the original immediately before publishing.
export async function comparePromptFile(
  id: string,
  expected: string | null,
  text: string,
) {
  const scene = scenes.find((item) => item.id === id);
  if (!scene || !process.dataDir) throw Error("提示词目录不可用");
  const root = process.dataDir + "/砚舟提示词";
  if (!(await lstat(root)).isDirectory()) throw Error("提示词目录异常");
  const path = root + "/" + scene.name + ".md";
  // Exclusive staging directory doubles as a per-scene writer lock. Never
  // truncate a user-created .tmp or follow a pre-existing staging symlink.
  const folder = root + "/.writing-" + id;
  const stage = folder + "/pending";
  await mkdir(folder, { mode: 0o700 });
  try {
    await writeFile(stage, text);
    if (promptText(await readFile(stage)) !== text) throw Error("写入校验失败");
    if (!(await lstat(root)).isDirectory()) return false;
    if (expected === null) {
      if (await regular(path)) return false;
    } else {
      if (
        !(await lstat(path)).isFile() ||
        promptText(await readFile(path)) !== expected
      )
        return false;
    }
    await rename(stage, path);
    return true;
  } finally {
    try {
      await unlink(stage);
    } catch {}
    try {
      await rmdir(folder);
    } catch {}
  }
}

// Supplementary documents stay inert. No archive-supplied path is used
// until every component has been checked below the private workspace.
async function regular(path: string) {
  try {
    return await lstat(path);
  } catch (e) {
    if ((e as { code?: string })?.code === "ENOENT") return null;
    throw e;
  }
}
function ownRoot(root: string) {
  return !!process.dataDir && root === process.dataDir + "/砚舟提示词";
}
export async function promptExtras(root: string) {
  const result: PromptDocuments = {};
  if (!ownRoot(root)) return result;
  let total = 0,
    count = 0;
  async function walk(dir: string, prefix: string) {
    if (!(await lstat(dir)).isDirectory()) throw Error("提示词目录无效");
    for (const name of await readdir(dir)) {
      if (name.startsWith(".") || name === "__pycache__") continue;
      const relative = prefix + name,
        path = dir + "/" + name,
        stat = await lstat(path);
      if (stat.isDirectory()) await walk(path, relative + "/");
      else if (!stat.isFile()) throw Error("提示词目录含有链接或特殊文件");
      else if (promptPath(relative) && !documentScene(relative)) {
        total += stat.size;
        if (
          ++count > 9900 ||
          total > 128 * 1024 * 1024 ||
          stat.size > maxDocument
        )
          throw Error("提示词文档过多或过大");
        const bytes = await readFile(path);
        if (bytes.length !== stat.size) throw Error("提示词文件有变化");
        result[relative] = promptText(bytes);
      }
    }
  }
  await walk(root, "");
  return result;
}
export async function comparePromptExtra(
  root: string,
  name: string,
  expected: string | null,
  text: string | null,
) {
  if (
    !ownRoot(root) ||
    !promptPath(name) ||
    documentScene(name) ||
    (text !== null && new TextEncoder().encode(text).length > maxDocument)
  )
    return false;
  const parts = name.split("/"),
    leaf = parts.pop()!;
  async function parent(create: boolean) {
    let dir = root;
    if (!(await lstat(dir)).isDirectory()) throw Error("提示词根目录异常");
    for (const part of parts) {
      dir += "/" + part;
      if (create && !(await regular(dir))) await mkdir(dir, { mode: 0o700 });
      if (!(await lstat(dir)).isDirectory()) throw Error("提示词目录异常");
    }
    return dir;
  }
  const dir = await parent(text !== null),
    target = dir + "/" + leaf;
  const lock = root + "/.restoring-extra",
    stage = lock + "/pending";
  await mkdir(lock, { mode: 0o700 });
  try {
    if (text !== null) {
      await writeFile(stage, text);
      if (promptText(await readFile(stage)) !== text) return false;
    }
    await parent(false);
    const current = await regular(target);
    if (
      current
        ? !current.isFile() ||
          current.size > maxDocument ||
          expected === null ||
          promptText(await readFile(target)) !== expected
        : expected !== null
    )
      return false;
    if (text === null) {
      if (!current) return false;
      // Remove a superseded document from the working set without
      // destroying its contents, even when portable backup was disabled.
      let folder =
        root +
        "/.before-restore-" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2);
      await mkdir(folder, { mode: 0o700 });
      for (const part of parts) {
        folder += "/" + part;
        await mkdir(folder, { mode: 0o700 });
      }
      await parent(false);
      if (promptText(await readFile(target)) !== expected) return false;
      await rename(target, folder + "/" + leaf);
      return true;
    }
    await rename(stage, target);
    return promptText(await readFile(target)) === text;
  } finally {
    try {
      await unlink(stage);
    } catch {}
    try {
      await rmdir(lock);
    } catch {}
  }
}
