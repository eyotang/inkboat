import { categories, category, type DirectoryStats } from "../core/space.ts";

// Read metadata only. No absolute path or filename leaves the adapter.
export async function measureDirectory(
  root: string | null,
  list: (path: string) => Promise<string[]>,
  metadata: (
    path: string,
  ) => Promise<{
    isFile(): boolean;
    isDirectory(): boolean;
    isSymbolicLink(): boolean;
    size: number;
  }>,
): Promise<DirectoryStats> {
  if (!root) throw Error("宿主未提供应用目录");
  const groups = categories.map((name) => ({ name, count: 0, bytes: 0 }));
  const files: DirectoryStats = { groups, bytes: 0, files: 0, skipped: 0 };
  const folders = [""];
  while (folders.length) {
    const relative = folders.pop()!;
    const path = relative ? root + "/" + relative : root;
    let names: string[];
    try {
      const folder = await metadata(path);
      if (folder.isSymbolicLink() || !folder.isDirectory()) throw Error();
      names = await list(path);
    } catch {
      if (!relative) throw Error("应用目录不可用");
      files.skipped++;
      continue;
    }
    for (let i = 0; i < names.length; i += 24) {
      await Promise.all(
        names.slice(i, i + 24).map(async (name) => {
          if (!name || name === "." || name === ".." || /[\\/\0]/.test(name)) {
            files.skipped++;
            return;
          }
          const child = relative ? relative + "/" + name : name;
          try {
            const item = await metadata(path + "/" + name);
            if (item.isSymbolicLink()) {
              files.skipped++;
              return;
            }
            if (item.isDirectory()) {
              folders.push(child);
              return;
            }
            if (
              !item.isFile() ||
              !Number.isSafeInteger(item.size) ||
              item.size < 0
            ) {
              files.skipped++;
              return;
            }
            const group = groups[categories.indexOf(category(child))];
            group.bytes += item.size;
            group.count++;
            files.bytes += item.size;
            files.files++;
          } catch {
            files.skipped++;
          }
        }),
      );
    }
  }
  return files;
}
