import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/core/library.ts";
import {
  unpack,
  pack,
  exportArchive,
  importArchive,
  digest,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x));
const read = (x) => JSON.parse(new TextDecoder().decode(x));
function batch(n, mutate = () => {}) {
  const lib = initial(),
    b = lib.books[0],
    c = b.chapters[0];
  b.name = "书" + n;
  b.volumeNames = ["第一卷", "空卷"];
  b.groupOverride = "分组" + n;
  c.body = "正文" + n;
  c.history.push("旧稿" + n);
  const data = unpack(exportArchive(lib));
  const id = String(data.lib.books[0].id),
    cid = data.lib.chapters[0].id;
  const file = "idb-blobs/reference/0";
  data.files[file] = Uint8Array.of(n, 2, 3);
  const table = (name, records) =>
    (data.files["idb/" + name + ".json"] = bytes({
      db: "fake",
      store: "kv",
      records,
    }));
  table("reference", [
    {
      key: id,
      value: {
        bookId: id,
        characters: [{ id: 4, bookId: id }],
        timelineEvents: [{ id: 6, characterIds: [4], chapterId: cid }],
        characterCanvasPositions: { 4: { x: n } },
        file: { __ewBlob: true, entry: file },
      },
    },
  ]);
  table("workflow", [
    { key: "run:1", value: { id: 1, bookId: id, activeTaskId: 2 } },
    { key: "task:2", value: { id: 2, runId: 1, chapterIds: [cid] } },
  ]);
  table("chat", [
    { key: "sessions:" + id, value: [{ id: 3, bookId: id }] },
    { key: "messages:3", value: [{ text: "会话" + n, sessionId: 3 }] },
  ]);
  data.w.settings.push({
    key: "bookWordCounts:guest",
    value: JSON.stringify({ [id]: n }),
  });
  mutate(data);
  return pack(data);
}
test("跨批同号书卷章、历史、空卷、参考关系及画布、工作流、对话、二进制附件", () => {
  const source = [batch(1), batch(2), batch(3)],
    before = source.map(digest);
  const combined = combineArchives(source),
    result = unpack(combined);
  assert.deepEqual(source.map(digest), before);
  const books = importArchive(combined, "merged").data.books;
  assert.equal(books.length, 3);
  assert.equal(new Set(result.w.versions.map((x) => x.id)).size, 3);
  const table = (name) => read(result.files["idb/" + name + ".json"]).records;
  assert.deepEqual(result.meta.counts.idb, {
    reference: 3,
    workflow: 3,
    chat: 3,
  });
  assert.equal(
    new Set(table("reference").map((r) => r.value.characters[0].id)).size,
    3,
  );
  for (let i = 0; i < 3; i++) {
    const id = String(result.lib.books[i].id);
    const b = books.find((b) => b.name === "书" + (i + 1));
    assert.equal(b.chapters[0].body, "正文" + (i + 1));
    assert.equal(b.chapters[0].history[0], "旧稿" + (i + 1));
    assert.ok(b.volumeNames.includes("空卷"));
    const ref = table("reference").find((r) => r.key === id).value;
    assert.equal(ref.bookId, id);
    assert.equal(ref.timelineEvents[0].characterIds[0], ref.characters[0].id);
    assert.equal(ref.characterCanvasPositions[ref.characters[0].id].x, i + 1);
    assert.equal(result.files[ref.file.entry][0], i + 1);
    const run = table("workflow").find((r) => r.value.bookId === id).value;
    const task = table("workflow").find(
      (r) => r.key === "task:" + run.activeTaskId,
    ).value;
    assert.equal(task.runId, run.id);
    assert.equal(task.chapterIds[0], result.lib.chapters[i].id);
    const session = table("chat").find((r) => r.key === "sessions:" + id)
      .value[0];
    assert.equal(
      table("chat").find((r) => r.key === "messages:" + session.id).value[0]
        .text,
      "会话" + (i + 1),
    );
    assert.equal(JSON.parse(result.w.settings[0].value)[id], i + 1);
  }
});
test("冲突与未知服务拒绝合并，输入不变", () => {
  const a = batch(1, (p) => p.w.settings.push({ key: "secret", value: "a" }));
  const b = batch(2, (p) => p.w.settings.push({ key: "secret", value: "b" }));
  const original = digest(a);
  assert.throws(() => combineArchives([a, b]), /设置冲突/);
  const bad = batch(
    2,
    (p) =>
      (p.files["idb/opaque.json"] = bytes({
        db: "x",
        store: "y",
        records: [{ key: "a", value: {} }],
      })),
  );
  assert.throws(() => combineArchives([a, bad]), /不支持|未支持/);
  assert.equal(digest(a), original);
});
test("统计、写作听书位置随书章重编号，外部排行编号保留", () => {
  const make = (n) =>
    batch(n, (p) => {
      const b = p.lib.books[0].id,
        c = p.lib.chapters[0].id;
      delete p.files["local-storage.json"];
      p.settings["ew-local-write-stats"] = JSON.stringify({
        days: { "2026-01-01": { [b]: n } },
        chapterBase: { [b + ":" + c]: n },
      });
      p.settings["ew-writing-positions"] = JSON.stringify({
        [b]: { [c]: { offset: n } },
      });
      p.settings["ew-listening-positions"] = JSON.stringify({
        [b]: { bookId: b, chapterId: c },
      });
      p.settings["ew-listening-finished-chapters"] = JSON.stringify({
        [b]: [c],
      });
      p.files["idb/rank.json"] = bytes({
        db: "rank",
        store: "items",
        records: [{ key: n, value: { bookId: b } }],
      });
    });
  const a = make(1),
    b = make(2),
    p = unpack(combineArchives([a, b]));
  const book = p.lib.books[1].id,
    c = p.lib.chapters[1].id;
  const get = (k) => JSON.parse(p.settings["ew-" + k]);
  assert.equal(get("local-write-stats").days["2026-01-01"][book], 2);
  assert.equal(get("local-write-stats").chapterBase[book + ":" + c], 2);
  assert.equal(get("writing-positions")[book][c].offset, 2);
  assert.deepEqual(get("listening-positions")[book], {
    bookId: book,
    chapterId: c,
  });
  assert.deepEqual(get("listening-finished-chapters")[book], [c]);
  assert.deepEqual(
    read(p.files["idb/rank.json"]).records[1],
    read(unpack(b).files["idb/rank.json"]).records[0],
  );
});
