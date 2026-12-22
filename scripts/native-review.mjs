import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "review",
  host: "Review",
  folder: "review-preview",
  names:
    "selected choices review adopted undo redo first first-discard last last-discard partial partial-discard middle middle-discard edit edit-discard all all-discard discard-undo discard-redo".split(
      " ",
    ),
});
