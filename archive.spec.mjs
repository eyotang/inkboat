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

test("混合标记普通输入、分段、替换、恢复和 ZIP 往返", async () => {
  const { replace, snapshot, restore } = await import("./library.ts");
  const data = initial(),
    c = data.books[0].chapters[0];
  const doc = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [
          { type: "text", text: "夜航", marks: [{ type: "bold" }] },
          { type: "text", text: "船", marks: [{ type: "italic" }] },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "夜航", marks: [{ type: "underline" }] },
        ],
      },
    ],
  };
  c.body = "夜航船\n夜航";
  c.formatted = { body: c.body, doc };
  c.rich = doc;
  const before = structuredClone(c.formatted);
  snapshot(c);
  write(c, "夜航船开了\n夜航");
  assert.deepEqual(c.rich.content[0].content[1], {
    type: "text",
    text: "船开了",
    marks: [{ type: "italic" }],
  });
  replace(c, "夜航", "晚风");
  assert.deepEqual(
    c.rich.content.map((b) => b.content[0].marks[0].type),
    ["bold", "underline"],
  );
  write(c, "晚风船开了\n新段\n晚风");
  assert.equal(c.rich.content[2].content[0].marks[0].type, "underline");
  assert.deepEqual(c.formats.at(-1), before);
  restore(c, c.history.length - 1);
  assert.deepEqual(c.formatted, before);
  const result = importArchive(exportArchive(data), "a").data.books[0]
    .chapters[0];
  assert.deepEqual(result.formatted, before);
  assert.equal(result.history.length, c.history.length);
});

test("IDB 清单严格对应表集合，按原版前缀和会话数组计数", () => {
  const fixture = (declared) =>
    packed((f, m) => {
      const table = (name, records) => {
        f["idb/" + name + ".json"] = encode({
          db: "fixture",
          store: "records",
          records,
        });
      };
      table("reference", [{ key: "1", value: {} }]);
      table("workflow", [
        { key: "run:1", value: {} },
        { key: "meta", value: {} },
      ]);
      table("chat", [
        { key: "sessions:1", value: [1, 2] },
        { key: "messages:1", value: [1] },
      ]);
      m.counts.idb = declared;
    });
  const valid = { reference: 1, workflow: 1, chat: 2 };
  assert.equal(importArchive(fixture(valid), "a").entries, 8);
  for (const bad of [
    { ...valid, reference: 99 },
    { ...valid, chat: 1 },
    { ...valid, workflow: 2 },
    { ...valid, other: 0 },
    { chat: 2, workflow: 1 },
  ])
    assert.throws(() => importArchive(fixture(bad), "a"), /资料/);
});
test("移动卷章后保留独立空卷及章节 ID", async () => {
  const { move, createVolume } = await import("./library.ts");
  const fresh = initial(),
    b = fresh.books[0];
  b.chapters[0].title = "原甲";
  b.chapters.push(
    { ...chapter(2), title: "原乙" },
    { ...chapter(3), volume: "卷二", title: "原丙" },
  );
  createVolume(b, "空卷");
  const first = exportArchive(fresh),
    data = importArchive(first, "a").data;
  const originalIds = data.books[0].chapters.map(c=>c.legacy.chapter.id);
  move(data.books[0], 1);
  move(data.books[0], 1, true);
  const result = importArchive(exportArchive(data, first), "b").data.books[0];
  assert.deepEqual(result.volumeNames, ["卷二", "第一卷", "空卷"]);
  assert.deepEqual(
    result.chapters.map((c) => c.title),
    ["原丙", "原乙", "原甲"],
  );
  assert.deepEqual(
    result.chapters.map((c) => c.legacy.chapter.id),
    originalIds.reverse(),
  );
});
