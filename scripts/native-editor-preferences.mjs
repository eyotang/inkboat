import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "editorprefs",
  folder: "editor-preferences-preview",
  host: "EditorPreferences",
  scenario: "EditorPreferences",
  names: ["restored", "preferences", "changed", "reopened"],
});
