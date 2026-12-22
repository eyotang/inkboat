import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "plainentities",
  folder: "plain-entities-preview",
  host: "Annotation",
  scenario: "PlainEntities",
  support: ["editingBook.ts", "annotationBook.ts"],
  names:
    "opening plain hover dismissed restored fallback scrolled scrollHover".split(
      " ",
    ),
});
