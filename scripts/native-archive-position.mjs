import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "archiveposition",
  folder: "archive-position-preview",
  host: "ArchivePosition",
  names: ["preview", "restored", "caret", "edited"],
  streamFiles: true,
});
