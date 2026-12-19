import { effect, signal } from "nsh";
import type { Desktop } from "../persistence/ports";
export function createReport(
  disk: Desktop,
  read: () => string,
  empty = "暂无有效拆解，请先拆解章节",
  label = "拆书报告",
) {
  const raw = signal(""),
    status = signal("");
  let revision = 0;
  function close() {
    revision++;
    raw.set("");
    status.set("");
  }
  effect(() => {
    if (raw() && raw() !== read()) close();
  });
  async function save() {
    close();
    const task = revision;
    const text = read();
    if (!text) {
      status.set(empty);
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
  return { raw, status, save, close };
}
