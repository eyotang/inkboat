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
    const match = /^inkboat-(auto|inc)-(0|[1-9][0-9]?)\.json$/.exec(file);
    if (!match) continue;
    const s = await lstat(path + "/" + file);
    if (s.isFile())
      rows.push({
        incremental: match[1] === "inc",
        slot: Number(match[2]) + 1,
        time: s.mtimeMs,
        size: s.size,
      });
  }
  return rows.sort((a, b) => b.time - a.time);
}
