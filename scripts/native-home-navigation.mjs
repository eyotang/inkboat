import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "homenav",
  folder: "home-nav-preview",
  host: "Annotation",
  scenario: "HomeNav",
  support: ["editingBook.ts"],
  names: "compact drawer library selected short wide".split(" "),
});
