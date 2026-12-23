import type { Desktop } from "../persistence/ports";
import { digest } from "../exchange/archive";
import { assetPath } from "../exchange/desktopRecords";
import {
  databaseStatements,
  prepareDatabase,
  readDatabase,
  verifyDatabase,
} from "../exchange/database";

type FileBytes = { arrayBuffer(): Promise<ArrayBuffer> };
export async function pickDatabase(disk: Desktop, folder: boolean) {
  let file: FileBytes | null | undefined;
  const assets: Record<string, Uint8Array> = {};
  if (folder) {
    const selection = await disk.pickDatabaseFolder?.();
    if (!selection?.length) return;
    for (const item of selection) {
      const relative = item.relativePath.split("/").slice(1).join("/");
      if (/^[^/]+\.db-(wal|journal)$/i.test(relative) && item.size)
        throw Error("检测到未合并的日志，请关闭源应用后重新复制完整数据库");
      if (/^[^/]+\.db$/i.test(relative) && relative !== "pending.db") {
        if (file) throw Error("请选择仅含一个砚舟数据库的文件夹");
        file = item.file;
      } else if (assetPath(relative)) {
        if (!item.file || assets[relative]) throw Error("附件过大或重复");
        assets[relative] = new Uint8Array(await item.file.arrayBuffer());
      }
    }
    if (!file)
      throw Error("文件夹根目录需包含 InkBoat.db，单个文件不超过 64 MiB");
  } else {
    const selected = await disk.pick();
    if (!selected) return;
    file = selected.file;
  }
  if (!file || !disk.dataDir) throw Error("无法读取数据库文件");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 16)) !== "SQLite format 3\0")
    throw Error("不是 SQLite 数据库");
  const hash = digest(bytes);
  const path = disk.dataDir + "/legacy-" + hash + ".sqlite";
  await disk.atomic(path, bytes);
  if (digest(await disk.readBytes(path)) !== hash)
    throw Error("数据库副本回读不符");
  return readDatabase((sql) => disk.query(path, sql), assets);
}

export async function saveDatabase(disk: Desktop, bytes: Uint8Array) {
  if (!disk.buildDatabase || !disk.dataDir) throw Error("桌面数据库不可用");
  const { tables, assets } = prepareDatabase(bytes);
  const directory =
    disk.dataDir +
    "/砚舟-" +
    Date.now() +
    "-" +
    Math.random().toString(36).slice(2);
  await disk.buildDatabase(
    directory,
    databaseStatements(tables),
    Object.keys(assets),
    async () => {
      const target = directory + "/pending.db";
      for (const [path, content] of Object.entries(assets)) {
        if (!assetPath(path)) throw Error("附件路径异常");
        const file = directory + "/" + path;
        await disk.ensureDirectory(file.slice(0, file.lastIndexOf("/")));
        await disk.atomic(file, content);
        if (digest(await disk.readBytes(file)) !== digest(content))
          throw Error("附件写入后不一致");
      }
      await verifyDatabase((sql) => disk.query(target, sql), tables);
    },
  );
  return directory + "/InkBoat.db";
}
