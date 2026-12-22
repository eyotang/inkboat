import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "otf",
  folder: "otf-preview",
  host: "Font",
  scenario: "Otf",
  sample: "/System/Library/Fonts/Supplemental/STIXGeneral.otf",
  names: ["otf", "staged", "saved"],
});
