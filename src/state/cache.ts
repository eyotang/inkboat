import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
export function createCache(disk: Desktop) {
  const status = signal(""),
    confirm = signal(false);
  let entries: Awaited<ReturnType<Desktop["rankFiles"]>> = [];
  let busy = false;
  function cancel() {
    entries = [];
    confirm.set(false);
    status.set("");
  }
  async function scan() {
    if (busy) return;
    busy = true;
    cancel();
    try {
      entries = await disk.rankFiles();
      status.set(
        "榜单缓存 " +
          entries.length +
          " 份 · " +
          entries.reduce((n, x) => n + x.size, 0) +
          " 字节，清理后无法对比上次名次",
      );
      confirm.set(!!entries.length);
    } catch {
      status.set("缓存目录不可用");
    } finally {
      busy = false;
    }
  }
  async function clear() {
    if (busy || !confirm()) return;
    busy = true;
    confirm.set(false);
    let cleared = 0;
    for (const entry of entries) {
      try {
        await disk.removeRank(entry);
        cleared++;
      } catch {}
    }
    status.set(
      "清理 " +
        cleared +
        " 份，变化或失败 " +
        (entries.length - cleared) +
        " 份",
    );
    entries = [];
    busy = false;
  }
  return { status, confirm, scan, clear, cancel };
}
