import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "illustration",
  folder: "illustration-preview",
  names:
    "person location faction move equipment monster item results artist artist-example world world-example artist-history models preview gallery".split(
      " ",
    ),
  host: "Illustration",
  sample: "assets/desk/ink.jpg",
  support: ["editingBook.ts", "annotationBook.ts"],
});
