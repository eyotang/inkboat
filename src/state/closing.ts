import { signal } from "nsh";
import { snapshot } from "../core/library";
import type { Session } from "./session";
export function createClosing(
  {
    c,
    access,
    ready,
    edit,
    repo,
    status,
    hasFiles,
    resolving,
    loading,
    conflict,
  }: Session,
  interrupt?: () => void,
  drainPosition?: () => Promise<void>,
  backupOnExit?: (updating?: boolean) => Promise<boolean>,
  restartApp?: () => void | Promise<void>,
  onCancel?: () => void,
) {
  const warning = signal(""),
    composing = signal(false);
  const busy = signal(false);
  let bypass = -1;
  const pending = new Set<() => boolean>();
  function beforeLeave(check: () => boolean) {
    pending.add(check);
    return () => {
      pending.delete(check);
    };
  }
  const flush = () =>
    !composing() && Array.from(pending).every((check) => check());
  function cancel() {
    bypass = -1;
    warning.set("");
  }
  async function check(
    afterRestore = false,
    beforeUpdate?: () => Promise<void>,
  ) {
    if (busy()) return false;
    cancel();
    if (composing()) {
      warning.set("请先完成或取消输入法组词，再关闭");
      return false;
    }
    if (!flush()) {
      warning.set("请先保存或取消当前编辑");
      return false;
    }
    if (!ready()) {
      if (beforeUpdate) return false;
      if (
        loading() ||
        resolving() ||
        (!conflict() && !status().includes("读取失败"))
      ) {
        warning.set("正在读取或恢复，请稍后再关闭");
        return false;
      }
      return true;
    }
    busy.set(true);
    try {
      // Interrupting a workflow can remove its lock while the preview is still visible.
      if (afterRestore) await repo.retryRestoredCopy();
      const draft = c();
      const capture =
        !afterRestore &&
        hasFiles &&
        !draft.workflowIncomplete &&
        !access.contentLocked(draft);
      interrupt?.();
      await drainPosition?.();
      if (!repo.current() && !backupOnExit && !beforeUpdate) return true;
      if (
        repo.current() &&
        capture &&
        c() === draft &&
        draft.body &&
        !draft.workflowIncomplete &&
        !access.contentLocked(draft) &&
        !status().includes("失败")
      ) {
        if (snapshot(draft)) edit(() => {});
      }
      const backup = backupOnExit?.(!!beforeUpdate);
      const revision = repo.current();
      const backedUp = await backup;
      if (backup && revision !== repo.current()) {
        warning.set("内容已变化，请重新确认关闭");
        return false;
      }
      const saved = await repo.drain();
      if (!ready() || composing() || saved.revision !== repo.current()) {
        warning.set("内容已变化，请重新确认关闭");
        return false;
      }
      if (saved.primary === "failed" || saved.copy === "failed") {
        bypass = saved.revision;
        warning.set(
          saved.primary === "failed"
            ? "本次修改未保存，退出将丢失修改"
            : "主文件已写入，副本写入失败",
        );
        return false;
      }
      if (backedUp === false) {
        bypass = saved.revision;
        warning.set("书库已保存，部分砚舟备份写入失败。可重试或继续退出");
        return false;
      }
      if (beforeUpdate) {
        await beforeUpdate();
        if (!ready() || !flush() || revision !== repo.current()) {
          warning.set("内容已变化，请重新确认更新");
          return false;
        }
      }
      return true;
    } catch {
      warning.set(
        beforeUpdate
          ? "备份或配置写入失败，已暂停更新"
          : "关窗检查失败，请先导出备份",
      );
      return false;
    } finally {
      busy.set(false);
    }
  }
  const canLeave = () =>
    bypass === repo.current() && ready() && !composing() && !busy();
  return {
    request: () => check(),
    prepareUpdate: (backup: () => Promise<void>) => check(false, backup),
    // NSH restarts directly without a quitRequest event.
    restart:
      restartApp &&
      (async () => {
        if (!(await check(true))) return false;
        await restartApp();
        return true;
      }),
    cancel() {
      cancel();
      onCancel?.();
    },
    canLeave,
    warning,
    composing,
    beforeLeave,
    flush,
    busy,
  };
}
