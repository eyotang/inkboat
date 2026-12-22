import { markdown } from "../core/prompts/markdown.ts";
import { scenes, type PromptEdits } from "../core/prompts/catalog.ts";
import type { Desktop } from "./ports.ts";

// Each export gets its own folder. Edited files from earlier exports and the
// source application's Documents folder are never opened for writing.
export async function exportPromptFiles(
  disk: Pick<Desktop, "dataDir" | "ensureDirectory" | "readText" | "atomic">,
  edits: PromptEdits,
) {
  if (!disk.dataDir) throw Error("当前环境没有应用文件目录");
  const files = scenes.map((file) => ({
    name: file.name + ".md",
    text: markdown(file, edits),
  }));
  const root = disk.dataDir + "/砚舟提示词";
  const folder =
    root +
    "/" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    Math.random().toString(36).slice(2, 8);
  await disk.ensureDirectory(root);
  await disk.ensureDirectory(folder);
  for (const file of files) {
    const path = folder + "/" + file.name;
    await disk.atomic(path, file.text);
    if ((await disk.readText(path)) !== file.text)
      throw Error("导出校验失败，请重试");
  }
  return folder;
}
