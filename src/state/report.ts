import { effect, signal } from "nsh";
import type { Desktop } from "../persistence/ports";
export function createReport(
  disk: Desktop,
  read: () => string,
  empty = "暂无有效拆解，请先拆解章节",
  label = "拆书报告",
  workbench?: { owner: () => object; read: () => string; name: () => string },
) {
  const raw = signal(""),
    status = signal("");
  let revision = 0;
  const saving = signal(false);
  let current = read;
  const result = signal<{ text: string; owner?: object; study: boolean } | null>(null);
  const copyStatus = signal("");
  const copying = signal(false);
  function valid(row: ReturnType<typeof result>) {
    return row && row === result() && row.owner === workbench?.owner() && row.text === current();
  }
  async function copy(write: (text: string) => Promise<string>) {
    const row = result();
    if (!row || !valid(row) || copying() || saving()) return;
    copying.set(true);
    try {
      const state = await write(row.text);
      if (state === "failed") throw Error("copy failed");
      if (valid(row)) copyStatus.set(state === "written" ? "报告已复制" : "已请求复制，尚未确认");
    } catch {
      if (valid(row)) {
        raw.set(row.text);
        copyStatus.set("复制失败，请手动选择文本");
      }
    } finally {
      if (row === result()) copying.set(false);
    }
  }
  function retry() {
    const row = result();
    if (row && valid(row)) return exportFile(row.study, true);
  }
  function close() {
    revision++;
    result.set(null);
    copying.set(false);
    copyStatus.set("");
    raw.set("");
    status.set("");
  }
  effect(() => {
    if (result() && !valid(result())) close();
  });
  async function exportFile(study: boolean, retrying = false) {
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
    const snapshot = {text, owner: workbench?.owner(), study};
    result.set(snapshot);
    const active = () => task === revision && valid(snapshot);
    if (format && disk.saveStudyMarkdown) {
      saving.set(true);
      status.set("请选择报告保存位置");
      try {
        const saved = await disk.saveStudyMarkdown(format.name(), text);
        if (!active()) return;
        if (saved !== false && saved !== text) throw Error("unverified export");
        if (saved === false) {
          if (!retrying) return close();
          raw.set(text);
          status.set("已取消导出，报告仍可复制或重试");
        } else status.set("已导出 Markdown 报告");
      } catch {
        if (active()) {
          raw.set(text);
          status.set("保存结果未确认，请先检查目标文件。可复制报告或另选位置重试");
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
    saving.set(true);
    status.set("正在写入" + label);
    try {
      await disk.atomic(path, text);
      if ((await disk.readText(path)) !== text) throw Error();
      if (!active()) return;
      status.set("已导出" + label + " " + path);
      try {
        await disk.reveal(path);
      } catch {}
    } catch {
      if (active()) {
        raw.set(text);
        status.set("保存结果未确认，请先检查目标文件。可复制报告或重新导出到新文件");
      }
    } finally {
      saving.set(false);
    }
  }
  return {
    copy, retry, copying, copyStatus,
    available: () => !!result() && !saving(),
    raw,
    status,
    saving,
    save: () => exportFile(false),
    saveWorkbench: () => exportFile(true),
    close,
  };
}
