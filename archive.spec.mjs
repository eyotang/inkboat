import { test } from "node:test";
import assert from "node:assert/strict";
import { importArchive, exportArchive, digest } from "./archive.ts";
import { initial, chapter, book, write } from "./library.ts";
import { unzipSync, zipSync } from "./vendor/codec.mjs";
import { createHash } from "node:crypto";
const encode = (x) => new TextEncoder().encode(JSON.stringify(x)),
  read = (x) => JSON.parse(new TextDecoder().decode(x));
function packed(edit) {
  const data = initial();
  data.books[0].chapters[0].body = "海风";
  const files = unzipSync(exportArchive(data));
  const meta = read(files["manifest.json"]);
  edit(files, meta);
  meta.checksums = Object.fromEntries(
    Object.entries(files)
      .filter(([k]) => k !== "manifest.json")
      .map(([k, v]) => [k, createHash("sha256").update(v).digest("hex")]),
  );
  files["manifest.json"] = encode(meta);
  return zipSync(files, { level: 1 });
}
test("校验、路径、关联、附件和冲突失败保护", () => {
  const original = packed(() => {}),
    a = unzipSync(original);
  a["writing.json"] = encode({});
  assert.throws(() => importArchive(zipSync(a, { level: 1 }), "a"), /校验/);
  for (const mutate of [
    (f) => {
      f["../bad"] = new Uint8Array(2);
    },
    (f, m) => {
      m.counts.chapters++;
    },
    (f) => {
      const r = read(f["library.json"]);
      r.chapters[0].volumeId = "999";
      f["library.json"] = encode(r);
    },
    (f) => {
      const r = read(f["writing.json"]);
      r.chapters[0].conflict = true;
      f["writing.json"] = encode(r);
    },
    (f) => {
      f["idb/reference.json"] = encode({
        db: "a",
        store: "b",
        records: [
          { key: "1", value: { __ewBlob: true, entry: "idb-blobs/missing" } },
        ],
      });
    },
    (f, m) => {
      m.counts.fonts = 1;
      f["fonts.json"] = encode([{ id: "font", name: "字" }]);
    },
  ])
    assert.throws(() => importArchive(packed(mutate), "a"));
  assert.equal(
    digest(original),
    createHash("sha256").update(original).digest("hex"),
  );
});
test("新建作品及跨书 ID 冲突、修改导出和重开", () => {
  const data = initial();
  data.books.push(book(2));
  data.books[1].chapters.push(chapter(2));
  data.books[1].chapters[1].body = "合成";
  const raw = exportArchive(data);
  const next = importArchive(raw, "test").data;
  assert.equal(next.books[1].chapters[1].body, "合成");
  write(next.books[1].chapters[1], "合成改写");
  assert.throws(() => exportArchive(next, new Uint8Array(100)));
  const restored = importArchive(exportArchive(next, raw), "again").data;
  assert.equal(restored.books[1].chapters[1].body, "合成改写");
  assert.deepEqual(restored.books[1].chapters[1].history, ["合成"]);
});
