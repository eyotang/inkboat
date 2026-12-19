import { appendLibrary } from "../core/identity.ts";
import { createIntegrity } from "./integrity.ts";
import { decode, type Library } from "../core/library.ts";
import type { Disk } from "./ports.ts";

const key = "library.v1",
  backupKey = key + ".backup",
  journal = "zip.restore.pending";
export type Conflict = { main: string; backup: string };
export class UnsavedRevision extends Error {}
type Outcome = {
  primary: "empty" | "saved" | "failed";
  copy: "unchecked" | "saved" | "failed";
  status: string;
};
export function createRepository(disk: Disk, report: (status: string) => void) {
  const { dataDir, storage, readText, atomic } = disk;
  const integrity = createIntegrity(disk);
  const mainPath = dataDir + "/inkboat-library.json",
    backupPath = dataDir + "/inkboat-recovery.json";
  let primary = Promise.resolve(),
    pending = Promise.resolve();
  let single: string | null = null;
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
      status: copy === "failed" ? "主文件已写入，副本写入失败" : "已保存",
    };
  }
  const current = () => revision;
  async function readRecord(value: string | null, path: string) {
    if (!dataDir || (value !== null && value !== "@file")) return value;
    try {
      return (await readText(path)) ?? null;
    } catch (error) {
      if ((error as { code?: string }).code === "ENOENT") return null;
      throw error;
    }
  }
  async function writePrimaryRecord(raw: string) {
    await storage.setItem(key, raw);
    if ((await storage.getItem(key)) !== raw) throw Error("主稿回读与写入不符");
  }
  async function readCopy() {
    return readRecord(await storage.getItem(backupKey), backupPath);
  }
  async function saveCopy(raw: string, id: number) {
    if (!dataDir) {
      await storage.setItem(backupKey, raw);
      if ((await readCopy()) !== raw) throw Error("副本校验失败");
      integrity.remember(raw);
      return;
    }
    await atomic(backupPath, raw);
    integrity.remember(raw);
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
    const pointer = await storage.getItem(key);
    const raw = await readRecord(pointer, mainPath);
    const copy = await readCopy();
    let data: Library;
    try {
      if (
        raw == null &&
        (pointer === "@file" ||
          copy !== null ||
          (await storage.getItem(backupKey)) === "@file")
      )
        throw Error();
      data = decode(raw);
    } catch {
      if (!copy) throw Error("无可用副本");
      data = decode(copy);
      integrity.remember(copy);
      outcome = { ...saved("saved"), status: "已恢复备份" };
      try {
        if (dataDir) {
          await atomic(mainPath, copy);
          await storage.setItem(key, "@file");
        } else {
          await writePrimaryRecord(copy);
        }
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
    if (raw != null) {
      report("正在核对主文件与副本");
      if (pointer === null) await storage.setItem(key, "@file");
      const state = await integrity.inspect(raw, copy);
      if (state === "conflict") {
        return {
          data,
          previousPath,
          status: "主副内容冲突，已禁止写入",
          conflict: { main: raw, backup: copy! },
        };
      }
      if (state === "repair") {
        const missing = !dataDir && copy === null;
        report(
          missing
            ? "仅有主稿，正在补写并校验副本，请勿退出"
            : "副本与主文件不一致，正在修复，请勿退出",
        );
        try {
          await saveCopy(raw, revision);
          if (dataDir && (await readCopy()) !== raw)
            throw Error("副本校验失败");
          outcome = saved("saved");
        } catch {
          outcome = saved("failed");
          if (missing) {
            single = raw;
            outcome.status = "仅有主稿，副本写入失败，请重试保存";
          }
        }
      } else {
        outcome = saved("saved");
        if ((await storage.getItem(backupKey)) === null)
          await storage.setItem(backupKey, "@file");
        if ((await storage.getItem(journal)) === "1")
          await storage.removeItem(journal);
      }
    }
    return { data, previousPath, status: outcome.status };
  }
  // Retry the exact bytes loaded, without normalizing or rewriting the only good record.
  function retrySingle() {
    const raw = single;
    if (raw === null) return false;
    const id = ++revision;
    report("仅有主稿，正在补写并校验副本，请勿退出");
    pending = pending.then(async () => {
      try {
        if (id !== revision) return;
        if ((await storage.getItem(key)) !== raw) throw Error("主稿变化");
        const currentCopy = await readCopy();
        if (currentCopy !== null && currentCopy !== raw)
          throw Error("副稿变化");
        if (id !== revision) return;
        if (currentCopy === null) await saveCopy(raw, id);
        else integrity.remember(raw);
        if (id !== revision) return;
        single = null;
        outcome = saved("saved");
      } catch {
        if (id !== revision) return;
        outcome = {
          ...saved("failed"),
          status: "仅有主稿，副本写入失败，请重试保存",
        };
      }
      report(outcome.status);
    });
    return true;
  }
  function save(raw: string) {
    single = null;
    const id = ++revision;
    clearTimeout(completion);
    report("保存中");
    primary = primary
      .then(async () => {
        if (id !== revision) return;
        await pending;
        if (id !== revision) return;
        await integrity.prepare(raw);
        if (id !== revision) return;
        if (!dataDir) return writePrimaryRecord(raw);
        await atomic(mainPath, raw);
        await storage.setItem(key, "@file");
      })
      .then(
        () => {
          if (id !== revision) return;
          outcome = {
            ...saved("unchecked"),
            status: "主文件已写入，正在写入副本",
          };
          // Minimum progress display time, never a deadline for durable success.
          let elapsed = false;
          completion = setTimeout(() => {
            elapsed = true;
            if (id === revision) report(outcome.status);
          }, 220);
          pending = pending
            .then(async () => {
              if (id === revision) await saveCopy(raw, id);
              if (id === revision) {
                outcome = saved("saved");
                if (elapsed) report(outcome.status);
              }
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
      await integrity.prepare(raw);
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
  async function resolveConflict(
    conflict: Conflict,
    choice: keyof Conflict,
    publish: (data: Library) => void,
  ) {
    const { main, backup } = conflict;
    const selected = decode(conflict[choice]);
    const other = choice === "main" ? backup : main;
    if (!dataDir) {
      // Limited host storage cannot guarantee room for two extra archives.
      // Merge without discarding either book tree. A failed first write leaves both intact.
      const currentIndex = selected.index;
      appendLibrary(selected, decode(other));
      selected.index = currentIndex;
      const raw = JSON.stringify(selected);
      if (
        (await storage.getItem(key)) !== main ||
        (await readCopy()) !== backup
      )
        throw Error("冲突记录已变化");
      await integrity.prepare(raw);
      await writePrimaryRecord(raw);
      ++revision;
      publish(selected);
      try {
        await saveCopy(raw, revision);
        outcome = saved("saved");
      } catch {
        outcome = saved("failed");
      }
      report(outcome.status);
      return "";
    }
    const safety = await snapshot(other);
    const retained = safety.replace("before-restore-", "conflict-choice-");
    await atomic(retained, conflict[choice]);
    if ((await readText(retained)) !== conflict[choice])
      throw Error("冲突副本校验失败");
    const current = await storage.getItem(key);
    if (
      (current === "@file" ? await readText(mainPath) : current) !== main ||
      (await readCopy()) !== backup
    )
      throw Error("冲突期间文件已变化");
    await commit(main, conflict[choice], safety, () => publish(selected));
    return safety;
  }
  return {
    retrySingle,
    resolveConflict,
    load,
    save,
    current,
    commit,
    snapshot,
    drain,
    readCopy,
    mainPath,
  };
}
export type Repository = ReturnType<typeof createRepository>;
