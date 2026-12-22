import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "generation",
  folder: "generation-preview",
  names: "running ordinary history other paused review".split(" "),
  host: "Generation",
  support: ["editingBook.ts", "generationBook.ts"],
});
