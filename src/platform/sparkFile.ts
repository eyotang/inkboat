import process from "process";
import { lstat, unlink } from "fs/promises";
import { atomic } from "./streamFile";

// A previously existing file never grants a deletion right. A subsequent
// atomic replacement (including identical audio from another window) revokes it.
export async function writeSpark(id: string, bytes: Uint8Array) {
  if (!process.dataDir || !/^[a-f0-9]{64}$/.test(id)) throw Error("附件路径异常");
  const path = process.dataDir + "/spark-" + id + ".bin";
  const before = await lstat(path).catch(error => {
    if (error?.code !== "ENOENT") throw error;
    return null;
  });
  if (before && (!before.isFile() || before.isSymbolicLink()))
    throw Error("附件路径异常");
  await atomic(path, bytes);
  if (before) return;
  const created = await lstat(path);
  return async (valid: () => boolean) => {
    const last = await lstat(path);
    if (last.isFile() && !last.isSymbolicLink() && last.size === created.size &&
        last.mtimeMs === created.mtimeMs && last.birthtimeMs === created.birthtimeMs &&
        valid()) await unlink(path);
  };
}
