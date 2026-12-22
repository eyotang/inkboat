import type { Desktop } from "./ports.ts";
import { exportFilename, type TransferFormat } from "../core/bookTransfer.ts";

// Never overwrite a same-day export. Keep the original title-date filename
// in its own folder and offer it to the file manager only after verification.
export async function saveBookFile(
  disk: Pick<Desktop, "dataDir" | "ensureDirectory" | "atomic" | "readText">,
  item: { name: string; format: TransferFormat; merge: boolean; raw: string },
  active: () => boolean,
) {
  if (!disk.dataDir) throw Error();
  const now = new Date();
  const name = exportFilename(item.name, item.format, now, item.merge);
  const dir =
    disk.dataDir +
    "/单书导出-" +
    now.getTime() +
    "-" +
    Math.random().toString(36).slice(2, 10);
  const path = dir + "/" + name;
  if (!active()) return;
  await disk.ensureDirectory(dir);
  if (!active()) return;
  await disk.atomic(path, item.raw);
  if (!active()) return;
  if ((await disk.readText(path)) !== item.raw) throw Error("文件校验失败");
  if (active()) return path;
}
