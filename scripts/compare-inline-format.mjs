import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const require = createRequire(
  resolve(process.argv[2] || ".tools/ew-ui-819f83e", "package.json"),
);
const { getSchema } = require("@tiptap/core");
const { StarterKit } = require("@tiptap/starter-kit");
const { EditorState, TextSelection } = require("prosemirror-state");
const schema = getSchema([StarterKit]);
const prefix = "潮水退得比往常更早。沈川站在旧码头上，望着";
const original = prefix + "归来的渡船。远处传来一声汽笛。";
const doc = schema.node("doc", null, [
  schema.node("paragraph", null, [schema.text(original)]),
]);
const state = EditorState.create({
  doc,
  selection: TextSelection.create(doc, prefix.length + 1),
});
const tr = state.tr
  .addStoredMark(schema.marks.bold.create())
  .insertText("离港三年")
  .removeStoredMark(schema.marks.bold)
  .insertText("才");
const expected = tr.doc.toJSON().content[0].content;
const logs = readFileSync(
  process.argv[3] || "evidence/nsh-213-round39/desktop.log",
  "utf8",
).split("\n");
for (const key of ["primary", "copy"]) {
  const match = "saved " + key + " ";
  const row = logs.find((line) => line.startsWith(match));
  assert.ok(row, "Missing " + key + " capture");
  assert.deepEqual(JSON.parse(row.slice(match.length)), expected);
  console.log(
    "PASS",
    key,
    "matches Tiptap StarterKit / ProseMirror runs",
    JSON.stringify(expected),
  );
}
