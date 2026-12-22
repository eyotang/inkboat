import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "portablejson",
  folder: "portable-json-preview",
  host: "PortableJson",
  support: ["portableBook.ts"],
  names: ["preview", "saved", "export", "again", "draft"],
});
