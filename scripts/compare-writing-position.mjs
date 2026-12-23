import { referenceUrl } from "./reference-root.mjs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

import { savePosition, restorePosition } from "../src/core/writingPosition.ts";

const require = createRequire(
  resolve(process.argv[2] || ".tools/ew-ui-819f83e", "package.json"),
);
const { getSchema } = require("@tiptap/core");
const { StarterKit } = require("@tiptap/starter-kit");
const schema = getSchema([StarterKit]);
const source = readFileSync(
  new URL(
    "src/storage/local-writing-position.ts",
    referenceUrl,
  ),
  "utf8",
);
const start = source.indexOf("export const isWritingPositionDrifted"),
  end = source.indexOf("export const forgetWritingPosition");
assert.ok(start >= 0 && end > start);
const { isWritingPositionDrifted } = await import(
  "data:text/javascript," +
    encodeURIComponent(stripTypeScriptTypes(source.slice(start, end)))
);
const p = (s) => schema.node("paragraph", null, s ? [schema.text(s)] : []);
const docs = [];
function add(nodes, plain = false) {
  const doc = schema.node("doc", null, nodes);
  const body = doc.textBetween(0, doc.content.size, "\n", "\n");
  const json = plain ? null : doc.toJSON();
  const record = savePosition(body, 0, 73, 0, json);
  assert.equal(record.contentSize, doc.content.size);
  docs.push({ doc, body, json, record });
}
for (const n of [
  0, 1, 2, 3, 5, 10, 49, 50, 51, 98, 99, 100, 101, 199, 200, 201, 202, 299, 300,
  599, 600, 799, 800, 801, 999, 1000, 1001, 1100, 1201,
]) {
  add([p("文".repeat(n))], true);
  add(
    Array.from({ length: n + 1 }, (_, i) => p(i % 2 ? "雨🌧" : "")),
    true,
  );
  add([
    schema.node("blockquote", null, [p("文".repeat(n)), p("潮")]),
    schema.node("paragraph", null, [
      schema.text("山", [schema.mark("bold")]),
      schema.node("hardBreak"),
      schema.text("水"),
    ]),
  ]);
  add([
    schema.node("bulletList", null, [
      schema.node("listItem", null, [p("林".repeat(n))]),
      schema.node("listItem", null, [p("海")]),
    ]),
  ]);
}
let comparisons = 0;
for (const old of docs)
  for (const next of docs) {
    const expected = isWritingPositionDrifted(
      { docSize: old.doc.content.size },
      next.doc.content.size,
    );
    const actual = restorePosition(old.record, next.body, next.json);
    assert.equal(actual.drifted, expected);
    assert.equal(actual.pos, expected ? next.body.length : 0);
    assert.equal(actual.scrollTop, expected ? 0 : 73);
    comparisons++;
  }
console.log(
  "PASS ProseMirror content.size",
  docs.length,
  "documents, reference drift decisions",
  comparisons,
);
