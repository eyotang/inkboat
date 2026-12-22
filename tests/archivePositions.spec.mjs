import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { initial, chapter, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import {
  positionStorageKey as key,
  positionKey,
  savePosition,
  positionRetention,
} from "../src/core/writingPosition.ts";
import { importedPositions } from "../src/exchange/archivePositions.ts";
import {
  pack,
  unpack,
  importArchive,
  exportArchive,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const fingerprint = (raw) => createHash("sha256").update(raw).digest("hex");
const now = Date.now(),
  ui = "ew-ui-preferences";
const sample = (offset = 9) => {
  const lib = initial(),
    b = lib.books[0];
  b.name = "归航";
  b.chapters.push({ ...chapter(2), body: "潮声渐近。\n远处的灯塔亮了。" });
  b.index = 1;
  const id = positionKey(b, b.chapters[1], fingerprint);
  assert.ok(id);
  return exportArchive(lib, undefined, true, true, {
    enabled: false,
    fingerprint,
    rows: { [id]: savePosition(b.chapters[1].body, offset, 125, now) },
  });
};
function edit(bytes, fn) {
  const pkg = unpack(bytes);
  delete pkg.files["local-storage.json"];
  const table = JSON.parse(pkg.settings[key]);
  const book = pkg.lib.books[0];
  const row = table[book.id][book.lastChapterId];
  fn(row, pkg);
  pkg.settings[key] = JSON.stringify(table);
  return pack(pkg);
}
function restore(bytes, target = initial()) {
  const pick = importArchive(bytes, "batch");
  const data = decode(JSON.stringify(pick.data));
  appendLibrary(target, data);
  return {
    pick,
    books: data.books,
    rows: importedPositions(
      pick.archivePositions,
      data.books,
      fingerprint,
      now,
    ),
  };
}
test("砚舟第二章第二段回写原编号，保留未识别字段、开关与滚动值", () => {
  const bytes = edit(sample(), (r, pkg) => {
    assert.deepEqual(r, {
      pos: 11,
      docSize: 17,
      updatedAt: new Date(now).toISOString(),
      scrollTop: 125,
    });
    r.extra = 42;
    pkg.settings[ui] = JSON.stringify({
      ...JSON.parse(pkg.settings[ui]),
      hiddenMenus: ["x"],
    });
  });
  const { pick, books, rows } = restore(bytes);
  assert.equal(pick.restoreWritingPosition, false);
  const b = books[0],
    c = b.chapters[b.index];
  assert.equal(b.index, 1);
  const id = positionKey(b, c, fingerprint);
  assert.equal(rows[id].pos, 9);
  rows[id].pos = 10;
  const out = exportArchive({ ...pick.data, books }, bytes, true, true, {
    enabled: true,
    rows,
    fingerprint,
  });
  edit(out, (r, pkg) => {
    assert.equal(r.extra, 42);
    assert.equal(r.pos, 12);
    assert.equal(r.scrollTop, 125);
    const prefs = JSON.parse(pkg.settings[ui]);
    assert.equal(prefs.restoreWritingPosition, true);
    assert.deepEqual(prefs.hiddenMenus, ["x"]);
  });
});
test("同包两次追加及跨批次合包分别按新书章编号恢复，不依赖标题", () => {
  const target = initial();
  const a = restore(sample(6), target),
    b = restore(sample(8), target);
  assert.notEqual(Object.keys(a.rows)[0], Object.keys(b.rows)[0]);
  const merged = restore(combineArchives([sample(6), sample(8)]));
  assert.deepEqual(
    Object.values(merged.rows)
      .map((r) => r.pos)
      .sort(),
    [6, 8],
  );
});
test("过期、损坏、越界日期忽略，正文大幅变化回章末并清空滚动", () => {
  for (const patch of [
    { updatedAt: new Date(now - positionRetention - 1).toISOString() },
    { updatedAt: new Date(now + 60001).toISOString() },
    { pos: -3 },
    { scrollTop: null },
    { docSize: "100" },
  ]) {
    assert.deepEqual(
      restore(edit(sample(), (r) => Object.assign(r, patch))).rows,
      {},
    );
  }
  const result = restore(edit(sample(), (r) => (r.docSize = 4000)));
  const [row] = Object.values(result.rows);
  assert.equal(row.pos, result.books[0].chapters[1].body.length);
  assert.equal(row.scrollTop, 0);
});
test("引文内换行、空段、中文和表情的有效插入点往返", () => {
  const lib = initial(),
    b = lib.books[0],
    c = b.chapters[0];
  c.body = "舟🌙\n渡\n\n河";
  const p = (...content) => ({ type: "paragraph", content }),
    text = (text) => ({ type: "text", text });
  const doc = {
    type: "doc",
    content: [
      {
        type: "blockquote",
        content: [p(text("舟🌙"), { type: "hardBreak" }, text("渡")), p()],
      },
      p(text("河")),
    ],
  };
  c.formatted = { body: c.body, doc };
  c.rich = doc;
  const id = positionKey(b, c, fingerprint);
  for (const pos of [0, 1, 3, 4, 5, 6, 7, 8]) {
    const rows = { [id]: savePosition(c.body, pos, 27, now, doc) };
    const out = restore(
      exportArchive(lib, undefined, true, true, {
        enabled: true,
        rows,
        fingerprint,
      }),
    );
    assert.equal(Object.values(out.rows)[0].pos, pos);
  }
});
test("砚舟 SQLite 经完整建表、校验、读回仍恢复第二章位置和开关", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { prepareDatabase, readDatabase, verifyDatabase, databaseStatements } =
    await import("../src/exchange/database.ts");
  const db = new DatabaseSync(":memory:");
  try {
    const { tables } = prepareDatabase(sample());
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    const { bytes } = await readDatabase(query);
    const { pick, rows } = restore(bytes);
    assert.equal(pick.restoreWritingPosition, false);
    assert.equal(Object.values(rows)[0].pos, 9);
    assert.equal(Object.values(rows)[0].scrollTop, 125);
  } finally {
    db.close();
  }
});
