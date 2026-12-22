import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "phone",
  folder: "phone-preview",
  host: "Screen",
  scenario: "Phone",
  names:
    "empty notch controls islandControls island holeControls hole wideControls wide start middle end styled".split(
      " ",
    ),
});
