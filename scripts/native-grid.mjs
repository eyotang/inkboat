import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "grid",
  folder: "grid-preview",
  host: "Screen",
  scenario: "Grid",
  names: "none solid dashed scrolled small large taller larger gapless off".split(" "),
});
