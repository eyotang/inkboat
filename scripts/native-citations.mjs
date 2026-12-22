import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "citations",
  folder: "citation-preview",
  host: "Screen",
  scenario: "Citation",
  support: ["editingBook.ts"],
  names: "open filter picked two closed again cleared".split(" "),
});
