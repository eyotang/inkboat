import type { createChapterSnapshots } from "./chapterSnapshots";
import { rotationSlot } from "../persistence/backupDisk";
import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import { loadIncrement, saveIncrement } from "../persistence/incremental";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createIncremental(
  disk: Desktop,
  { ready, data, repo }: Session,
  nav: Navigation,
  path: () => string,
  snapshots: ReturnType<typeof createChapterSnapshots>,
) {
  const message = signal(""),
    busy = signal(false),
    number = signal("");
  async function save() {
    if (!ready() || busy()) return;
    busy.set(true);
    message.set("正在校验增量块");
    try {
      snapshots.prepare();
      const folder = path(),
        raw = repo.serialize(data()),
        copies = data().preferences.copies;
      const key = "increment.cursor." + data().preferences.archiveDir;
      await disk.ensureDirectory(folder);
      const report = await snapshots.write(raw);
      const slot = await rotationSlot(disk,folder,key,copies,true);
      const result = await saveIncrement(disk, folder, slot, raw);
      await disk.storage.setItem(key, String(slot + 1));
      if (folder !== path()) {
        message.set("已写入切换前目录");
        return;
      }
      number.set(String(slot + 1));
      message.set(
        "增量备份 " +
          (slot + 1) +
          " · 新写 " +
          result.writes +
          " / " +
          result.total +
          " 个不同章节" + snapshots.label(report),
      );
    } catch {
      message.set("增量备份失败，请检查目录、空间及已有数据块");
    } finally {
      busy.set(false);
    }
  }
  async function read() {
    if (!ready() || busy()) return;
    busy.set(true);
    message.set("");
    nav.buffer.set("");
    try {
      const folder = path(),
        slot = Number(number()) - 1;
      const raw = await loadIncrement(disk, folder, slot);
      if (folder !== path() || Number(number()) - 1 !== slot || nav.buffer())
        throw Error();
      nav.buffer.set(raw);
      message.set("增量已校验，点击追加导入恢复");
      nav.message.set(message());
    } catch {
      message.set("编号无效、目录变化或增量损坏，未导入");
    } finally {
      busy.set(false);
    }
  }
  return { message, busy, number, save, read };
}
