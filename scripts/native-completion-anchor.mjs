import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "completionanchor",
  folder: "completion-anchor-preview",
  host: "Completion",
  scenario: "CompletionAnchor",
  names: "before ghost moved accepted undo redo".split(" "),
});
