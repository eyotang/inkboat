import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "themes",
  host: "Themes",
  folder: "theme-preview",
  sample: "assets/desk/bg7.jpg",
  streamFiles: true,
  names:
    "home skins bamboo mountains dragon forest city blossom magic reset switcher shelf-new desk-new choice-new shelf-yellow desk-yellow choice-yellow shelf-green desk-green choice-green shelf-dark desk-dark choice-dark custom custom-reopen".split(
      " ",
    ),
});
