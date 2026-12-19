import { signal } from "nsh";
import { snapshot } from "../core/library";
import type { Session } from "./session";
export function createClosing({
  c,
  ready,
  edit,
  repo,
  status,
  hasFiles,
  resolving,
  loading,
  conflict,
}: Session) {
  const warning = signal(""),
    composing = signal(false);
  const busy = signal(false);
  let bypass = -1;
  function cancel() {
    bypass = -1;
    warning.set("");
  }
  async function request() {
    if (busy()) return false;
    cancel();
    if (composing()) {
      warning.set("请先完成或取消输入法组词，再关闭");
      return false;
    }
    if (!ready()) {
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
      if (!repo.current()) return true;
      if (hasFiles && c().body && !status().includes("失败")) {
        const before = c().history;
        snapshot(c());
        if (before !== c().history) edit(() => {});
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
      return true;
    } catch {
      warning.set("关窗检查失败，请先导出备份");
      return false;
    } finally {
      busy.set(false);
    }
  }
  const canLeave = () =>
    bypass === repo.current() && ready() && !composing() && !busy();
  return { request, cancel, canLeave, warning, composing };
}
