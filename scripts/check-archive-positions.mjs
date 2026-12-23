import { referenceRoot } from "./reference-root.mjs";
// Run from the workspace with the read-only reference checkout and its
// staged frontend dependencies. Execute the original storage module in memory.
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";
import { initial } from "../src/core/library.ts";
import {
  positionKey,
  positionStorageKey as key,
  positionDrifted,
} from "../src/core/writingPosition.ts";
import {
  importedPositions,
  positionWriter,
} from "../src/exchange/archivePositions.ts";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const original = readFileSync(
  referenceRoot + "/src/storage/local-writing-position.ts",
  "utf8",
);
assert.equal(
  sha(original),
  "b4bbec8d188ffae22d97ce872a831e9d4f75353903a5f972a2efb615323b3093",
);
const values = new Map();
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    original.replace(/^import .*$/m, "").replaceAll("export ", ""),
  ) + "\n;({saveWritingPosition,readWritingPosition,isWritingPositionDrifted})",
  {
    appSettings: {
      getItem: (k) => values.get(k),
      setItem: (k, v) => values.set(k, v),
    },
  },
);
const require = createRequire(
  process.cwd() + "/.tools/ew-ui-819f83e/package.json",
);
const schema = require("@tiptap/core").getSchema([
  require("@tiptap/starter-kit").default,
]);
const book = initial().books[0],
  c = book.chapters[0];
book.legacy = { book: { id: 53 } };
c.legacy = { chapter: { id: 91 } };
const hash = positionKey(book, c, sha);
const n = (name, ...children) =>
  schema.nodes[name].createChecked(null, children);
const p = (...children) => n("paragraph", ...children);
const text = (s) => schema.text(s);
let total = 0;
for (const count of [1, 3, 13]) {
  const blocks = Array.from({ length: count }, (_, i) =>
    i % 3 === 0
      ? p(text("渡🌊口"), n("hardBreak"), text("来信"))
      : i % 3 === 1
        ? p()
        : p(text("深夜归航")),
  );
  for (const doc of [
    n("doc", ...blocks),
    n("doc", n("blockquote", ...blocks)),
    n("doc", n("bulletList", ...blocks.map((b) => n("listItem", b)))),
    n("doc", n("orderedList", n("listItem", p(), n("blockquote", ...blocks)))),
  ]) {
    const lines = [],
      points = [];
    doc.descendants((node, at) => {
      if (!node.isTextblock) return;
      const line = node.textBetween(0, node.content.size, "", "\n");
      const offset = lines.join("\n").length + (lines.length ? 1 : 0);
      for (let i = 0; i <= line.length; i++)
        if (!/[\udc00-\udfff]/.test(line[i] ?? ""))
          points.push([at + 1 + i, offset + i]);
      lines.push(line);
    });
    c.body = lines.join("\n");
    c.formatted = { body: c.body, doc: doc.toJSON() };
    for (const [pos, offset] of points) {
      const now = Date.now();
      assert(doc.resolve(pos).parent.isTextblock);
      api.saveWritingPosition(
        53,
        91,
        { pos, docSize: doc.content.size, scrollTop: total + 0.3 },
        now,
      );
      const expected = values.get(key);
      const rows = importedPositions(expected, [book], sha, now);
      assert.equal(rows[hash].pos, offset);
      const settings = {};
      const writer = positionWriter(settings, {
        enabled: true,
        rows,
        fingerprint: sha,
      });
      writer.save(book, c, "53", 91, c.formatted.doc);
      writer.finish(true);
      assert.deepEqual(JSON.parse(settings[key]), JSON.parse(expected));
      values.set(key, settings[key]);
      assert.equal(api.readWritingPosition(53, 91).pos, pos);
      total++;
    }
  }
}
let boundaries = 0;
for (const size of [2, 201, 999, 1000, 1001, 5000, 50000])
  for (const delta of [-1, 0, 1])
    for (const sign of [-1, 1]) {
      const next = Math.max(
        0,
        size + sign * (Math.floor(Math.max(200, size * 0.2)) + delta),
      );
      assert.equal(
        positionDrifted(size, next),
        api.isWritingPositionDrifted({ docSize: size }, next),
      );
      boundaries++;
    }
console.log(
  "PASS",
  total,
  "caret round trips across 12 ProseMirror documents via original save/read",
);
console.log("PASS", boundaries, "drift checks against the reference implementation 2.1.3");
