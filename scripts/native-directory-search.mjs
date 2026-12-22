import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "directorysearch",
  folder: "directory-search-preview",
  host: "Screen",
  scenario: "DirectorySearch",
  support: ["editingBook.ts"],
  names: "folded title jump volume empty fulltext wrap summary reset".split(" "),
});
