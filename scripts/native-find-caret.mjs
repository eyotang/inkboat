import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "findcaret",
  folder: "find-caret-preview",
  host: "Screen",
  scenario: "FindCaret",
  support: ["editingBook.ts"],
  names: "match one undo redo input".split(" "),
});
