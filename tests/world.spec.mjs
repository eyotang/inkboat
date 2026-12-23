import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
  digest,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const file = "idb/reference.json";
function fixture(id = "1") {
  const pkg = unpack(exportArchive(initial()));
  const chapter = String(pkg.lib.chapters[0].id);
  const doc = {
    version: 1,
    bookId: "1",
    worldSettingGroups: [{ id: 8, bookId: "1", title: "南" }],
    worldSettings: [
      {
        id: 16,
        bookId: id,
        name: "灯塔",
        groupId: "8",
        type: 0,
        detail: "旧",
        imageUrl: "图",
        sortNo: 2,
        relatedChapterIds: [chapter],
      },
      { id: 19, bookId: "1", name: "灯塔", type: 5, detail: "北", sortNo: 1 },
    ],
  };
  pkg.files[file] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-reference",
      store: "book-reference",
      keyPath: null,
      records: [{ key: "1", value: doc }],
    }),
  );
  return pack(pkg);
}
const docs = (raw) =>
  JSON.parse(new TextDecoder().decode(unpack(raw).files[file])).records.map(
    (x) => x.value,
  );
test("同名设定按编号更新、分组改名与图文关联跨批保留", () => {
  const raw = fixture(),
    sha = digest(raw),
    lib = importArchive(raw, "a").data;
  const cards = lib.books[0].cards;
  assert.deepEqual(
    cards.map((c) => c.content),
    ["北", "旧"],
  );
  assert.deepEqual(docs(exportArchive(lib, raw)), docs(raw));
  assert.equal(cards[1].world.group, "南");
  cards[1].world.group = "海边";
  cards[1].world.type = 3;
  cards[1].content = "灯";
  cards[0].removed = true;
  cards.push({
    kind: "设定",
    title: "岛",
    content: "新增",
    removed: false,
    world: { group: "海边", type: 0 },
  });
  const edited = exportArchive(decode(JSON.stringify(lib)), raw);
  const merged = combineArchives([edited, edited]);
  for (const doc of docs(merged)) {
    const item = doc.worldSettings.find((x) => x.detail === "灯");
    assert.equal(item.imageUrl, "图");
    assert.equal(item.type, 3);
    assert.equal(
      item.groupId,
      doc.worldSettings.find((x) => x.name === "岛").groupId,
    );
    assert.equal(
      item.relatedChapterIds[0],
      String(
        unpack(merged).lib.chapters.find(
          (x) => String(x.bookId) === String(doc.bookId),
        ).id,
      ),
    );
  }
  const cold = importArchive(merged, "b").data;
  for (const book of cold.books) {
    assert.equal(book.cards[0].removed, true);
    assert.equal(book.cards[1].world.group, "海边");
  }
  assert.equal(digest(raw), sha);
});
test("拒绝跨书设定", () =>
  assert.throws(() => importArchive(fixture("2"), "bad"), /设定归属/));
test("来源批次缺失、异书或异常章号不能借后批补齐，旧库重新导出同样拦截", () => {
  const raw = fixture(),
    original = importArchive(raw, "source").data;
  for (const target of ["3", ["3"], ["0"], [null], [[2]], [" 2"], ["02"]]) {
    const pkg = unpack(raw),
      table = JSON.parse(new TextDecoder().decode(pkg.files[file]));
    table.records[0].value.worldSettings[0].relatedChapterIds = target;
    pkg.files[file] = new TextEncoder().encode(JSON.stringify(table));
    const bad = pack(pkg),
      hash = digest(bad);
    const old = decode(JSON.stringify(original));
    old.books[0].archive.source = hash;
    assert.throws(() => importArchive(bad, "bad"), /设定关联章节/);
    assert.throws(() => combineArchives([raw, bad]), /设定关联章节/);
    assert.throws(() => combineArchives([bad, raw]), /设定关联章节/);
    assert.throws(() => exportArchive(old, bad), /设定关联章节/);
    assert.equal(digest(bad), hash);
  }
});
function eventPackage(target, owner = "1") {
  const pkg = unpack(fixture()),
    table = JSON.parse(new TextDecoder().decode(pkg.files[file]));
  table.records[0].value.timelineEvents = [
    {
      id: 21,
      bookId: owner,
      title: "靠岸",
      chapterId: target,
      timeOrder: 1,
      relatedEventIds: [],
    },
  ];
  pkg.files[file] = new TextEncoder().encode(JSON.stringify(table));
  return pack(pkg);
}
test("时间线缺失章节不得在合并时指向另一批，旧导入库不得重导", () => {
  const ok = eventPackage("2");
  const original = importArchive(ok, "sample").data;
  for (const target of ["3", "02", ["2"], 0, " 2"]) {
    const bad = eventPackage(target),
      hash = digest(bad);
    const old = decode(JSON.stringify(original));
    old.books[0].archive.source = hash;
    assert.throws(() => importArchive(bad, "bad"), /时间线关联章节/);
    assert.throws(() => combineArchives([ok, bad]), /时间线关联章节/);
    assert.throws(() => combineArchives([bad, ok]), /时间线关联章节/);
    assert.throws(() => exportArchive(old, bad), /时间线关联章节/);
    assert.equal(digest(bad), hash);
  }
});
test("时间线空关联允许，重号合并后每个事件指回原书", () => {
  for (const owner of ["2", null, ""])
    assert.throws(
      () => importArchive(eventPackage(2, owner), "wrong"),
      /时间线关联章节/,
    );
  for (const target of [null, undefined])
    assert.doesNotThrow(() => importArchive(eventPackage(target), "empty"));
  const raw = combineArchives([eventPackage(2), eventPackage("2")]);
  const chapters = unpack(raw).lib.chapters;
  for (const doc of docs(raw)) {
    const event = doc.timelineEvents[0];
    assert.equal(
      String(
        chapters.find((c) => String(c.id) === String(event.chapterId)).bookId,
      ),
      String(doc.bookId),
    );
  }
});
