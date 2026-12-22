import { nativePreview } from "./native-preview.mjs";
nativePreview({
  native: true,
  id: "fontarchive",
  folder: "font-archive-preview",
  host: "FontArchive",
  sample: "/System/Library/Fonts/Supplemental/STIXGeneral.otf",
  names: ["choose", "preview", "confirm", "result", "applied", "saved", "undo"],
});
