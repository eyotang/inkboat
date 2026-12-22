import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "chatmodel",
  folder: "chatmodel-preview",
  host: "Screen",
  scenario: "ChatModel",
  support: ["editingBook.ts", "chatModels.ts"],
  names: "open selected restored expanded settings".split(" "),
});
