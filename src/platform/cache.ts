import { readdir, lstat, unlink } from "fs/promises";
import process from "process";
const allowed = /^rank-[124]-[01]-[1-5]\.json$/;
export async function rankFiles() {
  const base = process.dataDir;
  if (!base) throw Error();
  const rows = [];
  for (const name of await readdir(base)) {
    if (!allowed.test(name)) continue;
    const s = await lstat(base + "/" + name);
    if (s.isFile()) rows.push({ name, size: s.size, time: s.mtimeMs });
  }
  return rows;
}
export async function removeRank(entry: {
  name: string;
  size: number;
  time: number;
}) {
  if (!process.dataDir || !allowed.test(entry.name)) throw Error();
  const path = process.dataDir + "/" + entry.name;
  const s = await lstat(path);
  if (!s.isFile() || s.size !== entry.size || s.mtimeMs !== entry.time)
    throw Error();
  await unlink(path);
}
