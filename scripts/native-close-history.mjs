import { nativePreview } from "./native-preview.mjs";

nativePreview({
  id: "historyclose",
  folder: "history-close-preview",
  host: "Screen",
  scenario: "CloseHistory",
  support: ["editingBook.ts", "historyBook.ts"],
  names: [],
});
