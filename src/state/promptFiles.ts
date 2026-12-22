import { signal } from "nsh";
import { previewMarkdown, setPrompt } from "../core/prompts/markdown";
import { workingValues } from "../core/prompts/working";
import { exportPromptFiles } from "../persistence/promptFiles";
import { createPromptSync } from "../persistence/promptSync";
import type { PromptEdits } from "../core/prompts/catalog";
import type { PromptFileDef } from "../core/prompts/types";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";

type Preview = ReturnType<typeof previewMarkdown>;
export function createPromptFiles(session: Session, disk: Desktop) {
  const warning = signal(""),
    working = signal(false);
  const workspace = createPromptSync(disk, (s) => warning.set(s));
  let queue = Promise.resolve();
  const unavailable = () => {
    warning.set("工作文件同步失败，提示词继续保存在书库中。");
  };
  async function prepare(edits: PromptEdits) {
    try {
      const changed = await workspace.prepare(edits);
      working.set(workspace.enabled());
      return changed;
    } catch {
      unavailable();
      return false;
    }
  }
  function enqueue(work: () => Promise<void>) {
    queue = queue.then(work).catch(unavailable);
    return queue;
  }
  async function durable() {
    const outcome = await session.repo.drain();
    return outcome.primary === "saved" && outcome.copy === "saved";
  }
  function loaded() {
    return enqueue(async () => workspace.loaded(await durable()));
  }
  function write(file: PromptFileDef) {
    if (!workspace.enabled()) return Promise.resolve();
    const edits = { ...session.data().promptEdits };
    const revision = workingValues(file, edits);
    return enqueue(async () => {
      if (!(await durable()) || !session.ready()) {
        warning.set("书库尚未保存，已暂停更新工作文件。");
        return;
      }
      // A later edit has its own job. A library restore must not silently
      // replace a document on behalf of an older, queued editor action.
      if (workingValues(file, session.data().promptEdits) !== revision) return;
      await workspace.write(file, edits);
    });
  }
  async function drain() {
    for (;;) {
      const pending = queue;
      await pending;
      if (pending === queue) return;
    }
  }
  async function revealWorking() {
    if (!workspace.root) return;
    try {
      await drain();
      await disk.ensureDirectory(workspace.root);
      await disk.reveal(workspace.root);
    } catch {
      status.set("无法打开提示词工作目录");
    }
  }
  const busy = signal(false),
    status = signal(""),
    preview = signal<Preview | null>(null);
  const folder = signal("");
  let source = "";
  function cancel() {
    preview.set(null);
    status.set("");
  }
  async function choose() {
    if (busy()) return;
    cancel();
    busy.set(true);
    try {
      const input = await disk.pick();
      if (!input) return;
      if (!input.file || !/\.(md|markdown)$/i.test(input.name))
        throw Error("请选择 Markdown 文件");
      const raw = await input.file.text();
      const edits = session.data().promptEdits;
      const result = previewMarkdown(raw, edits);
      if (!result.changes.length) {
        status.set("文件内容与当前提示词相同");
        return;
      }
      source = JSON.stringify(edits);
      preview.set(result);
    } catch (e) {
      status.set(e instanceof Error ? e.message : "提示词读取失败");
    } finally {
      busy.set(false);
    }
  }
  function accept() {
    const result = preview();
    if (!result || !session.ready() || session.failed()) return;
    preview.set(null);
    const edits = session.data().promptEdits;
    if (JSON.stringify(edits) !== source) {
      status.set("提示词已变化，请重新选择文件");
      return;
    }
    const next = { ...edits };
    for (const { part, after } of result.changes)
      setPrompt(next, result.file, part, after);
    session.edit(() => {
      session.data().promptEdits = next;
    });
    void write(result.file);
    status.set(result.file.name + " · 已导入 " + result.changes.length + " 段");
    return result.file;
  }
  async function saveFiles() {
    if (!disk.dataDir || busy()) return;
    busy.set(true);
    status.set("正在导出提示词…");
    try {
      const path = await exportPromptFiles(disk, session.data().promptEdits);
      folder.set(path);
      status.set("已导出全部场景，外部编辑后可选择 Markdown 导入");
    } catch (e) {
      status.set(e instanceof Error ? e.message : "导出失败，请检查应用目录");
    } finally {
      busy.set(false);
    }
  }
  async function reveal() {
    if (!disk.dataDir || busy()) return;
    try {
      const path = folder() || disk.dataDir + "/砚舟提示词";
      await disk.ensureDirectory(path);
      await disk.reveal(path);
    } catch {
      status.set("无法打开提示词目录");
    }
  }
  return {
    warning,
    working,
    prepare,
    async archive(edits: PromptEdits) {
      await drain();
      return workspace.archive(edits);
    },
    async plan(...args: Parameters<typeof workspace.plan>) {
      await drain();
      return workspace.plan(...args);
    },
    loaded,
    write,
    drain,
    revealWorking,
    busy,
    folder,
    status,
    preview,
    cancel,
    choose,
    accept,
    saveFiles,
    reveal,
  };
}
