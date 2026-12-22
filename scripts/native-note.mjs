import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "note",
  folder: "note-preview",
  host: "Screen",
  scenario: "Note",
  names:
    "empty newTag saved adding suggest restored second options updated changed library".split(
      " ",
    ),
});
