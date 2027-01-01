import { checkLibrarySize, LibraryCapacity } from "./fileBudget.ts";
import { libraryLock, ChangedLibrary } from "./libraryLock.ts";
import { appendStudy, receiveStudies, receiveStudyProgress } from "../core/studyMerge.ts";
import { appendLibrary } from "../core/identity.ts";
import { createIntegrity } from "./integrity.ts";
import { decode, defaults, type Library } from "../core/library.ts";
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
  const preferenceKey = "editor.preferences";
  let preferences: Library["preferences"] | undefined;
  const readLibrary = (raw: string | null) => decode(raw, preferences);
  function serialize(data: Library) {
    return JSON.stringify(dataDir ? { ...data, preferences: undefined } : data);
  }
  async function savePreferences(value?: string) {
    if (!dataDir || !value || value === JSON.stringify(preferences)) return;
    await storage.setItem(preferenceKey, value);
    preferences = JSON.parse(value);
  }
  const mainPath = dataDir + "/inkboat-library.json",
    backupPath = dataDir + "/inkboat-recovery.json";
  const guard = libraryLock(disk, mainPath, backupPath);
  let primary = Promise.resolve(),
    pending = Promise.resolve();
  let single: string | null = null;
  let restoreCopy: { revision: number; hash: string } | undefined;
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
    return guard.exclusive(async () => {
      const result = await loadRecords();
      await guard.remember();
      return result;
    });
  }
  async function loadRecords() {
    if (dataDir) {
      const stored = await storage.getItem(preferenceKey);
      preferences = stored ? JSON.parse(stored) : { ...defaults };
    }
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
      data = readLibrary(raw);
    } catch {
      if (!copy) throw Error("无可用副本");
      data = readLibrary(copy);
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
    return { data, previousPath, status: outcome.status, fresh: raw === null };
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
  function failedWrite(error: unknown) {
    outcome = {
      primary: "failed",
      copy: "unchecked",
      status:
        error instanceof LibraryCapacity ? error.message : error instanceof ChangedLibrary
          ? "保存失败，" + error.message
          : "保存失败，请复制备份",
    };
    report(outcome.status);
  }
  // The lock spans the intent, primary rename, and recovery copy. Even when
  // another local edit arrives mid-write, finish this pair before releasing.
  async function persistLocked(raw: string, id: number, prefs?: string) {
    try {
      checkLibrarySize(raw);
      if (prefs) await savePreferences(prefs);
      await integrity.prepare(raw);
      await atomic(mainPath, raw);
      await storage.setItem(key, "@file");
      try {
        await saveCopy(raw, id);
        outcome = saved("saved");
      } catch {
        outcome = saved("failed");
      }
    } finally {
      await guard.remember();
    }
    if (id === revision) report(outcome.status);
  }
  type Book = Library["books"][number];
  // Poll only on the study page. Never acknowledge a changed version if the
  // user edited during I/O, or if the two durable copies do not agree.
  async function refreshStudy(
    read: () => Library,
    publish: (next: Library) => void,
    valid: () => boolean,
  ) {
    if (!guard.enabled || !valid()) return false;
    const settled = await drain();
    if (settled.primary === "failed" || settled.copy === "failed") return false;
    return guard.exclusive(async () => {
      const state = await guard.inspect();
      if (!state.changed || !valid() || revision !== settled.revision) return false;
      if (!state.raw || state.raw !== state.copy) throw new ChangedLibrary();
      const next = receiveStudyProgress(read(), readLibrary(state.raw));
      if (!next) throw new ChangedLibrary();
      guard.accept(state.stamp);
      integrity.remember(state.raw);
      revision++;
      outcome = saved("saved");
      publish(next);
      return true;
    });
  }
  async function checkStudy() {
    if (!guard.enabled) return;
    const settled = await drain();
    if (settled.primary === "failed" || settled.copy === "failed") throw new UnsavedRevision();
    await guard.exclusive(async () => {
      if (revision !== settled.revision) throw new UnsavedRevision();
      await guard.check();
    });
  }
  async function importStudy(
    current: () => Library,
    candidate: Book,
    find: (books: Book[]) => Book | undefined,
    publish: (next: Library) => void,
    valid: () => boolean,
  ) {
    const settled = await drain();
    if (!guard.enabled || settled.primary === "failed")
      throw new UnsavedRevision();
    const work = guard.exclusive(async () => {
      const state = await guard.inspect();
      if (!valid() || revision !== settled.revision)
        throw new UnsavedRevision();
      if (state.changed && (!state.raw || state.raw !== state.copy))
        throw new ChangedLibrary();
      const external = state.changed ? readLibrary(state.raw) : undefined;
      const result = appendStudy(current(), external, candidate, find);
      if (!result) throw new ChangedLibrary();
      if (external) integrity.remember(state.copy);
      clearTimeout(completion);
      const id = ++revision;
      if (result.reused) {
        guard.accept(state.stamp);
        if (external) {
          outcome = saved("saved");
          publish(result.next);
        }
        report(outcome.status);
        return result;
      }
      single = null;
      restoreCopy = undefined;
      const raw = serialize(result.next);
      report("保存中");
      publish(result.next);
      try {
        await persistLocked(raw, id);
      } catch (error) {
        if (id === revision) failedWrite(error);
      }
      return result;
    });
    primary = Promise.all([primary, work.catch(() => {})]).then(() => {});
    return work;
  }
  function save(
    input: string | Library,
    selection?: {
      current: () => Library;
      publish: (next: Library) => void;
    },
  ) {
    let raw = typeof input === "string" ? input : serialize(input);
    const prefs = typeof input === "string" ? undefined : JSON.stringify(input.preferences);
    single = null;
    restoreCopy = undefined;
    const id = ++revision;
    clearTimeout(completion);
    report("保存中");
    if (guard.enabled) {
      primary = primary
        .then(async () => {
          if (id !== revision) return;
          await pending;
          await guard.exclusive(async () => {
            if (!selection) await guard.check();
            else {
              // A different window may have appended a study between our
              // successful import and the author opening the workbench.
              const state = await guard.inspect();
              if (id !== revision) return;
              if (state.changed) {
                const local = selection.current();
                if (
                  !state.raw ||
                  state.raw !== state.copy ||
                  !local.books[local.index]?.studySource ||
                  (typeof input === "string" ? JSON.stringify(local) : serialize(local)) !== raw
                )
                  throw new ChangedLibrary();
                const next = receiveStudies(local, readLibrary(state.raw));
                if (!next) throw new ChangedLibrary();
                raw = serialize(next);
                integrity.remember(state.copy);
                guard.accept(state.stamp);
                selection.publish(next);
              }
            }
            if (id === revision) {
              await persistLocked(raw, id, prefs);
            }
          });
        })
        .catch((error) => {
          if (id === revision) failedWrite(error);
        });
      return;
    }
    primary = primary
      .then(async () => {
        if (id !== revision) return;
        await pending;
        if (id !== revision) return;
        if (dataDir) checkLibrarySize(raw);
        await savePreferences(prefs);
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
        (error) => {
          if (id === revision) failedWrite(error);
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
  // A marker write can fail after the file rename. Inspect the actual files
  // as well as any inline records, including removed cards and shared copies.
  async function discardUnreferenced(id: string, remove: () => Promise<void>) {
    await guard.exclusive(async () => {
      const records = [await storage.getItem(key), await storage.getItem(backupKey)];
      if (dataDir) {
        records.push(await readRecord(null, mainPath), await readRecord(null, backupPath));
        if ((records[0] === "@file" && !records[2]) || (records[1] === "@file" && !records[3])) return;
      }
      for (const raw of records) {
        if (raw == null || (dataDir && raw === "@file")) continue;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed?.books) || JSON.stringify(parsed).includes(id)) return;
      }
      await remove();
    });
  }
  const snapshotKey = (path: string) => "editor.before." + disk.fingerprint(path);
  async function readSnapshot(path: string) {
    const stored = await storage.getItem(snapshotKey(path));
    return decode(await readText(path), stored ? JSON.parse(stored) : preferences);
  }
  async function snapshot(input: string | Library) {
    const before = typeof input === "string" ? input : serialize(input);
    if (!dataDir) throw Error();
    const path = dataDir + "/before-restore-" + Date.now() + ".json";
    await atomic(path, before);
    if ((await readText(path)) !== before) throw Error("原库快照校验失败");
    if (typeof input !== "string")
      await storage.setItem(snapshotKey(path), JSON.stringify(input.preferences));
    return path;
  }
  // Caller locks edits before entry. Only the main rename publishes the new state.
  async function commit(
    before: string,
    raw: string,
    safety: string,
    publish: () => void,
    prefs?: Library["preferences"],
  ) {
    if (!dataDir) throw Error();
    checkLibrarySize(raw);
    const settled = await drain();
    if (settled.primary === "failed") throw new UnsavedRevision();
    return guard.exclusive(async () => {
      await guard.check();
      if (settled.revision !== revision) throw new UnsavedRevision();
      try {
        clearTimeout(completion);
        report("正在提交恢复");
        try {
          if ((await storage.getItem(key)) !== "@file")
            await atomic(mainPath, before);
          await storage.setItem(key, "@file");
          if (safety) await storage.setItem("zip.previous", safety);
          await integrity.prepare(raw);
          await storage.setItem(journal, "1");
          const priorPreferences = preferences;
          if (prefs) await savePreferences(JSON.stringify(prefs));
          try {
            await atomic(mainPath, raw);
          } catch (error) {
            if ((await readText(mainPath).catch(() => null)) !== raw) {
              if (prefs && priorPreferences)
                await savePreferences(JSON.stringify(priorPreferences));
              throw error;
            }
          }
        } catch (error) {
          report(settled.status);
          throw error;
        }
        restoreCopy = undefined;
        const applied = ++revision;
        publish();
        report("已提交，正在写入副本");
        try {
          await saveCopy(raw, applied);
          outcome = saved("saved");
        } catch {
          outcome = saved("failed");
          restoreCopy = { revision: applied, hash: disk.fingerprint(raw) };
        }
        report(outcome.status);
        return outcome;
      } finally {
        await guard.remember();
      }
    });
  }
  // Only retry the copy from this restore, without rewriting the primary.
  // A later edit takes ownership of both files and invalidates this retry.
  async function retryRestoredCopy() {
    const task = restoreCopy;
    if (!task || task.revision !== revision) return;
    pending = pending.then(() =>
      guard
        .exclusive(async () => {
          await guard.check();
          if (task !== restoreCopy || revision !== task.revision) return;
          try {
            const raw = await readText(mainPath);
            if (
              disk.fingerprint(raw) !== task.hash ||
              (await storage.getItem(key)) !== "@file" ||
              revision !== task.revision
            )
              return;
            await saveCopy(raw, task.revision);
            await guard.remember();
            if (revision !== task.revision) return;
            restoreCopy = undefined;
            outcome = saved("saved");
            report(outcome.status);
          } catch {
            // Keep the failure visible to the close guard.
          }
        })
        .catch(() => {}),
    );
    await pending;
  }
  async function resolveConflict(
    conflict: Conflict,
    choice: keyof Conflict,
    publish: (data: Library) => void,
  ) {
    const { main, backup } = conflict;
    const selected = readLibrary(conflict[choice]);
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
    serialize,
    discardUnreferenced,
    stageAttachment: guard.exclusive,
    refreshStudy,
    checkStudy,
    importStudy,
    guarded: guard.enabled,
    retrySingle,
    retryRestoredCopy,
    resolveConflict,
    load,
    save,
    current,
    commit,
    snapshot,
    readSnapshot,
    drain,
    readCopy,
    mainPath,
  };
}
export type Repository = ReturnType<typeof createRepository>;
