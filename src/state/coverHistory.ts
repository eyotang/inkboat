import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import { readHistory, type CoverRecord } from "../core/cover";

export function createCoverHistory(disk: Desktop) {
  const rows = signal<CoverRecord[]>([]);
  const notice = signal("");
  const path = disk.dataDir + "/cover-history.json";
  let loading: Promise<void> | undefined;
  let locked = false;
  function load() {
    if (!disk.dataDir) return Promise.resolve();
    return (loading ??= disk
      .readText(path)
      .then((raw) => {
        rows.set(readHistory(raw));
      })
      .catch((error) => {
        if (error?.code === "ENOENT") return;
        locked = true;
        notice.set("封面记录无法读取，已保留原文件。本次记录仅在窗口中显示。");
      }));
  }
  async function add(row: CoverRecord) {
    await load();
    const next = [row, ...rows().filter((item) => item.url !== row.url)].slice(
      0,
      8,
    );
    // Native Shell limits each file write to 8 MiB, including the base64 expansion.
    let bytes = 2;
    for (const [i, item] of next.entries()) {
      bytes += new TextEncoder().encode(JSON.stringify(item)).length + 1;
      if (bytes > 8 * 1024 * 1024) {
        next.length = i;
        break;
      }
    }
    rows.set(next);
    if (!disk.dataDir || locked) return;
    try {
      await disk.atomic(path, JSON.stringify(next));
      notice.set("");
    } catch {
      notice.set("封面记录写入失败，本次记录仅在窗口中显示。");
    }
  }
  return { rows, notice, load, add };
}
