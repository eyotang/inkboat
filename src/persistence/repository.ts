import { decode, type Library } from "../core/library.ts";
import type { Disk } from "./ports.ts";

const key = "library.v1",
  backupKey = key + ".backup",
  journal = "zip.restore.pending";
export function createRepository(disk: Disk, report: (status: string) => void) {
  const { dataDir, storage, readText, atomic } = disk;
  const mainPath = dataDir + "/inkboat-library.json",
    backupPath = dataDir + "/inkboat-recovery.json";
  let primary = Promise.resolve(),
    pending = Promise.resolve();
  let revision = 0,
    completion: number | undefined;
  const current = () => revision;
  async function readCopy() {
    const copy = await storage.getItem(backupKey);
    return copy === "@file" && dataDir ? readText(backupPath) : copy;
  }
  async function saveCopy(raw: string, id: number) {
    if (!dataDir) return storage.setItem(backupKey, raw);
    await atomic(backupPath, raw);
    if (id !== revision) return;
    await storage.setItem(backupKey, "@file");
    if (
      id === revision &&
      (await storage.getItem(journal)) === "1" &&
      id === revision
    )
      await storage.removeItem(journal);
  }
  async function load() {
    const previous = dataDir ? await storage.getItem("zip.previous") : null;
    const previousPath =
      previous &&
      previous.startsWith(dataDir + "/before-restore-") &&
      /^before-restore-\d+\.json$/.test(previous.slice(dataDir!.length + 1))
        ? previous
        : "";
    let raw = await storage.getItem(key),
      data: Library;
    try {
      if (raw === "@file") raw = await readText(mainPath);
      if (raw == null && (await readCopy()) != null) throw Error();
      data = decode(raw);
    } catch {
      const copy = await readCopy();
      if (!copy) throw Error("无可用副本");
      data = decode(copy);
      let status = "已恢复备份";
      if (dataDir)
        try {
          await atomic(mainPath, copy);
          await storage.setItem(key, "@file");
        } catch {
          status = "已恢复备份 · 主文件修复失败，请重试保存";
        }
      return { data, previousPath, status };
    }
    let status = raw == null ? "尚未写入" : "已保存";
    if (dataDir && raw != null && (await storage.getItem(journal)) === "1") {
      try {
        await saveCopy(raw, revision);
      } catch {
        status = "已保存 · 副本写入失败";
      }
    }
    return { data, previousPath, status };
  }
  function save(raw: string) {
    const id = ++revision;
    clearTimeout(completion);
    report("保存中");
    primary = primary
      .then(async () => {
        if (id !== revision) return;
        if (!dataDir) return storage.setItem(key, raw);
        await atomic(mainPath, raw);
        await storage.setItem(key, "@file");
      })
      .then(
        () => {
          if (id !== revision) return;
          completion = setTimeout(() => {
            if (id === revision) report("已保存");
          }, 220);
          pending = pending
            .then(async () => {
              if (id === revision) await saveCopy(raw, id);
            })
            .catch(() => {
              if (id === revision) {
                clearTimeout(completion);
                report("已保存 · 副本写入失败");
              }
            });
        },
        () => {
          if (id === revision) report("保存失败，请复制备份");
        },
      );
  }
  async function drain() {
    for (;;) {
      const id = revision;
      await primary;
      await pending;
      if (id === revision) return;
    }
  }
  async function snapshot(before: string) {
    if (!dataDir) throw Error();
    const path = dataDir + "/before-restore-" + Date.now() + ".json";
    await atomic(path, before);
    if ((await readText(path)) !== before) throw Error("原库快照校验失败");
    return path;
  }
  // Caller locks edits before entry. Only the main rename publishes the new state.
  async function commit(
    before: string,
    raw: string,
    safety: string,
    publish: () => void,
  ) {
    if (!dataDir) throw Error();
    await drain();
    clearTimeout(completion);
    report("正在提交恢复");
    if ((await storage.getItem(key)) !== "@file")
      await atomic(mainPath, before);
    await storage.setItem(key, "@file");
    if (safety) await storage.setItem("zip.previous", safety);
    await storage.setItem(journal, "1");
    try {
      await atomic(mainPath, raw);
    } catch (error) {
      if ((await readText(mainPath)) !== raw) throw error;
    }
    const applied = ++revision;
    publish();
    report("已提交，正在写入副本");
    try {
      await saveCopy(raw, applied);
      report("已保存");
    } catch {
      report("已保存 · 副本写入失败");
    }
  }
  return { load, save, current, commit, snapshot, drain, readCopy, mainPath };
}
export type Repository = ReturnType<typeof createRepository>;
