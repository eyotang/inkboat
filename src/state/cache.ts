import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import { cleanable, type DirectoryStats, type RankFile } from "../core/space";

type Host = Pick<
  Desktop,
  "dataDir" | "storage" | "measureDirectory" | "rankFiles" | "removeRank"
>;

// Match the source app's UTF-16 estimate, separately from filesystem bytes.
// Keys and values never reach the UI. Only explicitly prefixed temporary entries are removable.
async function keyUsage(storage: Host["storage"]) {
  if (!storage.keys) return null;
  const temporary = new Set<string>();
  let count = 0,
    bytes = 0;
  for (const key of await storage.keys()) {
    const value = await storage.getItem(key);
    if (value === null) continue;
    if (key.startsWith("ew-cache-")) temporary.add(key);
    count++;
    bytes += (key.length + value.length) * 2;
  }
  return {
    count,
    bytes,
    temporary: temporary.size,
    includes: (key: string) => temporary.has(key),
  };
}

export function createCache(disk: Host) {
  const status = signal(""),
    entries = signal<RankFile[]>([]),
    busy = signal(false);
  const summary = signal<DirectoryStats | null>(null),
    keys = signal<Awaited<ReturnType<typeof keyUsage>>>(null);
  const measuring = signal(false),
    notice = signal(""),
    freed = signal<number | null>(null);
  const retained = signal<RankFile[]>([]);
  const confirm = () => entries().length > 0;
  let request = 0,
    report = 0;
  function cancel() {
    request++;
    entries.set([]);
    retained.set([]);
    status.set("");
    freed.set(null);
  }
  async function refresh() {
    const ticket = ++report;
    measuring.set(true);
    notice.set("");
    const [dir, kv] = await Promise.allSettled([
      disk.measureDirectory && disk.dataDir
        ? disk.measureDirectory()
        : Promise.resolve(null),
      keyUsage(disk.storage),
    ]);
    if (ticket !== report) return;
    summary.set(dir.status === "fulfilled" ? dir.value : null);
    keys.set(kv.status === "fulfilled" ? kv.value : null);
    if (!summary())
      notice.set(
        disk.dataDir
          ? "应用数据目录暂不可用，请稍后刷新"
          : "当前宿主未提供应用数据目录",
      );
    measuring.set(false);
  }
  function prepareTemporary() {
    const snapshot = keys();
    if (!snapshot || measuring() || busy()) return null;
    return {
      count: snapshot.temporary,
      clear: () => clearTemporary(snapshot.includes),
    };
  }
  async function clearTemporary(includes: (key: string) => boolean) {
    if (busy() || measuring() || !disk.storage.keys) return;
    busy.set(true);
    status.set("");
    try {
      const removable = (await disk.storage.keys()).filter(
        (key) => key.startsWith("ew-cache-") && includes(key),
      );
      for (const key of removable) await disk.storage.removeItem(key);
      status.set(
        removable.length
          ? "已清理 " + removable.length + " 项临时缓存"
          : "暂无可清理的临时缓存",
      );
    } catch {
      status.set("缓存未完全清理，请重新检查存储状态");
    } finally {
      await refresh();
      busy.set(false);
    }
  }
  async function scan() {
    if (busy()) return;
    cancel();
    const ticket = request;
    busy.set(true);
    try {
      const list = cleanable(await disk.rankFiles());
      if (ticket !== request) return;
      entries.set(list);
      status.set(
        list.length
          ? "榜单缓存 " +
              list.length +
              " 份 · " +
              list.reduce((n, x) => n + x.size, 0) +
              " 字节，清理后无法对比上次名次"
          : "暂无可清理的榜单缓存",
      );
    } catch {
      if (ticket === request) status.set("缓存目录不可用");
    } finally {
      busy.set(false);
    }
  }
  async function clear() {
    if (busy() || !confirm()) return;
    const snapshot = entries(),
      ticket = request;
    busy.set(true);
    entries.set([]);
    status.set("正在清理榜单缓存");
    const failed: RankFile[] = [];
    let bytes = 0;
    // The host rechecks file type, size and modification time before unlinking.
    for (const item of snapshot) {
      try {
        await disk.removeRank(item);
        bytes += item.size;
      } catch {
        failed.push(item);
      }
    }
    if (ticket === request) {
      retained.set(failed);
      freed.set(bytes);
      status.set(
        "清理 " +
          (snapshot.length - failed.length) +
          " 份，变化或失败 " +
          failed.length +
          " 份",
      );
    }
    busy.set(false);
    if (summary() || measuring()) await refresh();
  }
  return {
    status,
    confirm,
    scan,
    prepareTemporary,
    clear,
    cancel,
    busy,
    entries,
    summary,
    keys,
    notice,
    refresh,
    measuring,
    freed,
    retained,
  };
}
