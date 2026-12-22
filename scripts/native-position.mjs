import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "position",
  folder: "position-preview",
  host: "Screen",
  scenario: "Position",
  names: "before next restored input reopen resume empty first".split(" "),
});
