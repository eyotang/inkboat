import { scenes } from "./catalog.ts";
import type { PromptFileDef } from "./types.ts";

export type PromptDocuments = Record<string, string>;
export const documentName = (file: PromptFileDef) => file.name + ".md";
export const documentKey = (path: string) =>
  path.normalize("NFC").toLowerCase();
const names = new Map(
  scenes.map((file) => [documentKey(documentName(file)), file]),
);
export const documentScene = (name: string) => names.get(documentKey(name));
export const maxDocument = 8 * 1024 * 1024;
export function promptPath(path: string) {
  return (
    /\.(md|txt)$/i.test(path) &&
    !/[\\:\u0000-\u001f]/.test(path) &&
    path
      .split("/")
      .every(
        (part) =>
          part.length > 0 &&
          !part.startsWith(".") &&
          !["__pycache__", "__proto__", "constructor", "prototype"].includes(
            part,
          ),
      )
  );
}
export function promptText(bytes: Uint8Array) {
  if (bytes.length > maxDocument) throw Error("提示词文件超过 8 MiB");
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (raw.includes("\0")) throw Error("提示词文件含有无效字符");
  return bytes[0] === 239 &&
    bytes[1] === 187 &&
    bytes[2] === 191 &&
    !raw.startsWith("\uFEFF")
    ? "\uFEFF" + raw
    : raw;
}
