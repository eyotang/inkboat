// Run against the same local dependencies used to build the reference implementation.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { matchOffsets, replacementRange } from "../src/core/bookFind.ts";
const require = createRequire(
  resolve(process.argv[2] || ".tools/ew-ui-819f83e", "package.json"),
);
const { Schema } = require("prosemirror-model");
const { EditorState, TextSelection } = require("prosemirror-state");
const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "text*" },
    text: {},
  },
});
let count = 0;
for (const [body, query] of [
  ["甲沈川乙沈川丙沈川丁", "沈川"],
  ["灯灯灯灯", "灯"],
  ["ABcdABcd", "AB"],
  ["序🛶文🛶", "🛶"],
  ["序沈川甲\n乙沈川丙沈川丁", "沈川"],
  ["船\n\n船\n岸", "船"],
]) {
  const doc = schema.node(
    "doc",
    null,
    body
      .split("\n")
      .map((line) =>
        schema.node("paragraph", null, line ? [schema.text(line)] : []),
      ),
  );
  // ProseMirror has two paragraph boundary tokens for each plain newline.
  const pos = (n) => n + body.slice(0, n).split("\n").length;
  const offset = (doc, n) => {
    const at = doc.resolve(n);
    return n - 1 - at.index(0);
  };
  const offsets = matchOffsets(body, query);
  for (const starts of [offsets, ...offsets.map((o) => [o])])
    for (const value of ["", "水", "江岸", "陆长风", "🌊潮汐"])
      for (let start = 0; start <= body.length; start++)
        for (let end = start; end <= body.length; end++) {
          const state = EditorState.create({
            doc,
            selection: TextSelection.create(doc, pos(start), pos(end)),
          });
          const tr = state.tr;
          for (const at of [...starts].reverse())
            tr.insertText(value, pos(at), pos(at + query.length));
          const expected = {
            start: offset(tr.doc, tr.selection.from),
            end: offset(tr.doc, tr.selection.to),
          };
          const actual = replacementRange(
            { start, end },
            starts,
            query.length,
            value.length,
          );
          assert.deepEqual(
            actual,
            expected,
            JSON.stringify({
              body,
              starts,
              value,
              start,
              end,
              expected,
              actual,
            }),
          );
          count++;
        }
}
console.log("PASS", count, "replacement selections compared with ProseMirror");
