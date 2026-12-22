import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "typewriter",
  folder: "typewriter-preview",
  host: "Screen",
  scenario: "Typewriter",
  names: "ratio70 ratio60 ratio50 ratio40 chapter return".split(" "),
});
