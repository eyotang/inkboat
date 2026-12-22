import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "sensitive",
  folder: "sensitive-preview",
  host: "Screen",
  scenario: "Sensitive",
  names: "empty added off single hits detail normal".split(" "),
});
