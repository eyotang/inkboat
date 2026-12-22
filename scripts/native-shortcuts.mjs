import { nativePreview } from "./native-preview.mjs";

nativePreview({
  id: "shortcuts",
  folder: "shortcut-preview",
  host: "Screen",
  scenario: "Shortcut",
  support: ["editingBook.ts"],
  names:
    "selection picker missing initials choice insert undo redo quote line duplicate whole drop clear multi wide cross guard question find match".split(
      " ",
    ),
});
