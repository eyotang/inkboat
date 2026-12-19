import { decode, type Library } from "../core/library.ts";
import type { Disk } from "./ports.ts";

const key = "library.v1",
  backupKey = key + ".backup",
  journal = "zip.restore.pending";
export class UnsavedRevision extends Error {}
type Outcome = {
  primary: "empty" | "saved" | "failed";
  copy: "unchecked" | "saved" | "failed";
  status: string;
};
export function createRepository(disk: Disk, report: (status: string) => void) {
  const { dataDir, storage, readText, atomic } = disk;
  const mainPath = dataDir + "/inkboat-library.json",
    backupPath = dataDir + "/inkboat-recovery.json";
  let primary = Promise.resolve(),
    pending = Promise.resolve();
  let revision = 0,
    completion: number | undefined;
  let outcome: Outcome = {
    primary: "empty",
    copy: "unchecked",
    status: "尚未写入",
  };
  function saved(copy: Outcome["copy"]): Outcome {
    return {
      primary: "saved",
      copy,
      status: copy === "failed" ? "已保存 · 副本写入失败" : "已保存",
    };
  }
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
      outcome = { ...saved("saved"), status: "已恢复备份" };
      if (dataDir)
        try {
          await atomic(mainPath, copy);
          await storage.setItem(key, "@file");
        } catch {
          outcome = {
            primary: "failed",
            copy: "saved",
            status: "已恢复备份 · 主文件修复失败，请重试保存",
          };
        }
      return { data, previousPath, status: outcome.status };
    }
    if (raw != null) outcome = saved("unchecked");
    if (dataDir && raw != null && (await storage.getItem(journal)) === "1") {
      try {
        await saveCopy(raw, revision);
        outcome = saved("saved");
      } catch {
        outcome = saved("failed");
      }
    }
    return { data, previousPath, status: outcome.status };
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
          outcome = saved("unchecked");
          completion = setTimeout(() => {
            if (id === revision) report(outcome.status);
          }, 220);
          pending = pending
            .then(async () => {
              if (id === revision) await saveCopy(raw, id);
              if (id === revision) outcome = saved("saved");
            })
            .catch(() => {
              if (id === revision) {
                clearTimeout(completion);
                outcome = saved("failed");
                report(outcome.status);
              }
            });
        },
        () => {
          if (id === revision) {
            outcome = {
              primary: "failed",
              copy: "unchecked",
              status: "保存失败，请复制备份",
            };
            report(outcome.status);
          }
        },
      );
  }
  async function drain() {
    for (;;) {
      const id = revision;
      await primary;
      await pending;
      if (id === revision) return { ...outcome, revision: id };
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
    const settled = await drain();
    if (settled.primary === "failed") throw new UnsavedRevision();
    clearTimeout(completion);
    report("正在提交恢复");
    try {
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
    } catch (error) {
      report(settled.status);
      throw error;
    }
    const applied = ++revision;
    publish();
    report("已提交，正在写入副本");
    try {
      await saveCopy(raw, applied);
      outcome = saved("saved");
    } catch {
      outcome = saved("failed");
    }
    report(outcome.status);
  }
  return { load, save, current, commit, snapshot, drain, readCopy, mainPath };
}
export type Repository = ReturnType<typeof createRepository>;
