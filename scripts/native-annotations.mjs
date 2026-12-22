import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "annotations",
  folder: "annotation-preview",
  names: "body hover prefs hidden background font grid focus".split(" "),
  host: "Annotation",
  support: ["editingBook.ts", "annotationBook.ts"],
});
