import { effect, signal } from "nsh";
import type { Desktop } from "../persistence/ports";
export function createReport(
  disk: Desktop,
  read: () => string,
  empty = "暂无有效拆解，请先拆解章节",
  label = "拆书报告",
  workbench?: { read: () => string; name: () => string },
) {
  const raw = signal(""),
    status = signal("");
  let revision = 0;
  const saving = signal(false);
  let current = read;
  function close() {
    revision++;
    raw.set("");
    status.set("");
  }
  effect(() => {
    if (raw() && raw() !== current()) close();
  });
  async function exportFile(study: boolean) {
    if (saving()) return;
    close();
    const task = revision;
    const format = study ? workbench : undefined;
    current = format?.read ?? read;
    const text = current();
    if (!text) {
      status.set(format ? "还没有已拆解的章节，先拆解后再导出" : empty);
      return;
    }
    if (format && disk.saveStudyMarkdown) {
      saving.set(true);
      status.set("请选择报告保存位置");
      try {
        const saved = await disk.saveStudyMarkdown(format.name(), text);
        if (task === revision) status.set(saved ? "已导出 Markdown 报告" : "");
      } catch {
        if (task === revision) {
          raw.set(text);
          status.set("导出失败，请复制报告或重试");
        }
      } finally {
        saving.set(false);
      }
      return;
    }
    if (!disk.dataDir) {
      raw.set(text);
      status.set("无文件目录，请全选复制并另存为 .md");
      return;
    }
    const path =
      disk.dataDir +
      (label === "拆书报告" ? "/study-" : "/journal-") +
      Date.now() +
      "-" +
      task +
      ".md";
    status.set("正在写入" + label);
    try {
      await disk.atomic(path, text);
      if ((await disk.readText(path)) !== text) throw Error();
      if (task !== revision) return;
      status.set("已导出" + label + " " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      if (task === revision) {
        raw.set(text);
        status.set("导出未确认，请复制报告或重试");
      }
    }
  }
  return {
    raw,
    status,
    saving,
    save: () => exportFile(false),
    saveWorkbench: () => exportFile(true),
    close,
  };
}
