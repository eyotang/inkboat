import { signal } from "nsh";
import { directory, validFolder } from "../core/folders";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
export function createFolders(disk: Desktop, { data, edit, ready }: Session) {
  const name = signal(""),
    status = signal(""),
    busy = signal(false);
  const rows = signal<Awaited<ReturnType<Desktop["archiveEntries"]>>>([]);
  const prefs = () => data().preferences;
  const path = () => directory(disk.dataDir, prefs().archiveDir);
  async function list() {
    if (!disk.dataDir) {
      status.set("无文件目录");
      return;
    }
    const current = path();
    try {
      const items = await disk.archiveEntries(current);
      if (current !== path()) return;
      rows.set(items);
      status.set(
        items.length
          ? "按修改时间排列，请先读取再确认追加"
          : "目录中暂无轮换备份",
      );
    } catch {
      rows.set([]);
      status.set("无法读取备份目录");
    }
  }
  async function select(value: string) {
    if (busy() || !ready()) return;
    const id = value.trim().toLowerCase();
    if (id !== "" && !validFolder(id)) {
      status.set("目录名限 1–32 个中文、英文字母、数字、横线或下划线");
      return;
    }
    if (!disk.dataDir) {
      status.set("无文件目录");
      return;
    }
    busy.set(true);
    const previous = prefs();
    try {
      await disk.ensureDirectory(directory(disk.dataDir, id));
      if (!ready() || previous !== prefs()) return;
      edit(() => {
        prefs().archiveDir = id;
      });
      rows.set([]);
      name.set("");
      await list();
    } catch {
      status.set("目录不可用，保留原设置");
    } finally {
      busy.set(false);
    }
  }
  return {
    name,
    rows,
    list,
    select,
    status,
    path,
    clear: () => rows.set([]),
    reveal: async () => {
      try {
        await disk.reveal(path());
      } catch {
        status.set("无法打开文件夹");
      }
    },
  };
}
