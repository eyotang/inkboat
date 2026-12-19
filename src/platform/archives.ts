import { mkdir, lstat, readdir } from "fs/promises";
export async function ensureDirectory(path: string) {
  await mkdir(path, { recursive: true });
  if (!(await lstat(path)).isDirectory()) throw Error("不是文件夹");
}
export async function archiveEntries(path: string) {
  if (!(await lstat(path)).isDirectory()) throw Error("不是文件夹");
  const names = await readdir(path);
  const rows = [];
  for (const file of names) {
    if (!/^inkboat-auto-(0|[1-9][0-9]?)\.json$/.test(file)) continue;
    const s = await lstat(path + "/" + file);
    if (s.isFile())
      rows.push({
        slot: Number(file.slice(13, -5)) + 1,
        time: s.mtimeMs,
        size: s.size,
      });
  }
  return rows.sort((a, b) => b.time - a.time);
}
