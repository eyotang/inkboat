import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "inlineformat",
  folder: "inline-format-preview",
  host: "Screen",
  scenario: "InlineFormat",
  names: "before armed bold plain undo redo chapter return".split(" "),
});
