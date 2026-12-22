import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "longentities",
  folder: "long-entities-preview",
  host: "Annotation",
  scenario: "LongEntities",
  support:["editingBook.ts","annotationBook.ts"],
  names:"opening hover dismissed restored middle ending back".split(" "),
});
