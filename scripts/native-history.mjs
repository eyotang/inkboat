import { nativePreview } from "./native-preview.mjs";

nativePreview({
  id: "history",
  folder: "history-preview",
  host: "Screen",
  scenario: "History",
  support: ["editingBook.ts", "historyBook.ts"],
  names:
    "draft menu preview diff middle confirm oldest cancelled choice recovered rollback compareBack resize returned same empty save".split(
      " ",
    ),
});
