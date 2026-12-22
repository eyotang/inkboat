import {
  documentKey,
  documentName,
  documentScene,
  promptPath,
  promptText,
  maxDocument,
  type PromptDocuments,
} from "../core/prompts/documents.ts";
import { parseWorking, adoptWorking } from "../core/prompts/working.ts";
import type { PromptEdits } from "../core/prompts/catalog.ts";
type Files = Record<string, Uint8Array>;
const prefix = "prompts/";
export function readPromptArchive(files: Files) {
  const docs: PromptDocuments = {},
    edits: PromptEdits = {},
    names = new Set<string>();
  let skipped = 0,
    managed = 0;
  for (const [path, bytes] of Object.entries(files)) {
    if (!path.startsWith(prefix)) continue;
    const relative = path.slice(prefix.length);
    if (!promptPath(relative)) {
      skipped++;
      continue;
    }
    const key = documentKey(relative);
    if (names.has(key)) throw Error("提示词文件名重复：" + relative);
    names.add(key);
    const file = documentScene(relative);
    try {
      const text = promptText(bytes);
      if (file) {
        adoptWorking(edits, parseWorking(file, text, {}));
        managed++;
      }
      docs[file ? documentName(file) : relative] = text;
    } catch {
      if (file) throw Error("提示词「" + file.name + "」格式或分段异常");
      skipped++;
    }
  }
  return { docs, edits, skipped, managed };
}
export function writePromptArchive(
  files: Files,
  docs: PromptDocuments,
  first: boolean,
) {
  const keys = new Map(
    Object.keys(docs).map((name) => [documentKey(name), name]),
  );
  if (keys.size !== Object.keys(docs).length) throw Error("提示词文件名重复");
  // Duplicate paths from imported batches must resolve to the same working
  // document before combining archives. Keep unknown attachments opaque.
  for (const path of Object.keys(files)) {
    if (
      path.startsWith(prefix) &&
      keys.has(documentKey(path.slice(prefix.length)))
    )
      delete files[path];
  }
  if (!first) return;
  for (const [name, text] of Object.entries(docs)) {
    if (!promptPath(name)) throw Error("提示词文件名异常");
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > maxDocument) throw Error("提示词文件超过 8 MiB");
    files[prefix + name] = bytes;
  }
}
