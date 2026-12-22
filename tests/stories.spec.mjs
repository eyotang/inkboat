import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
import { parseBookJson, exportBookJson } from "../src/exchange/bookTransfer.ts";
import { singleBook, readTransfer } from "../src/exchange/legacy.ts";
import {
  arrangeStories,
  emptyStories,
  newLine,
  newNode,
  removeNode,
  removeLine,
  storyLayout,
} from "../src/core/stories.ts";
function sample(name = "孤岛") {
  const r = (id, fields) => ({ bookId: "17", userId: "guest", id, ...fields });
  return {
    version: 1,
    book: { id: 17, title: name },
    volumes: [r(11, { title: "卷一" })],
    chapters: [r(12, { volumeId: "11", title: "开场", textContent: "风声" })],
    reference: {
      characters: [r(40, { name: "小夏" })],
      worldSettings: [r(41, { name: "港口" })],
      timelineEvents: [
        r(42, {
          title: "离家",
          storylineId: "20",
          chapterId: "12",
          timeOrder: 1,
        }),
      ],
      storylines: [
        r(20, {
          title: "渡江",
          lineType: "main",
          goal: "过河",
          keyCharacterIds: ["40"],
          firstChapterId: "12",
          payload: { unread: name, id: 1, chapterId: 12 },
        }),
        r(21, { title: "遣返", lineType: "branch" }),
      ],
      storylineRelations: [
        r(23, {
          fromStorylineId: "20",
          toStorylineId: "21",
          relationType: "influence",
          strength: 4,
          extra: [123],
        }),
      ],
      storylineNodes: [
        r(30, {
          storylineId: "20",
          title: "初见",
          chapterIds: ["12"],
          characterIds: ["40"],
          settingIds: ["41"],
          successorNodeIds: ["31"],
          positionX: 0,
          positionY: 20,
          tags: ["码头"],
          payload: { unknown: "保留" },
        }),
        r(31, {
          storylineId: "21",
          title: "初见",
          predecessorNodeIds: ["30"],
          positionX: 370,
          positionY: 0,
        }),
      ],
      storylineNodeRelations: [
        r(32, {
          fromNodeId: "30",
          toNodeId: "31",
          relationType: "cause",
          description: "因为",
          strength: 3,
          style: "dot",
        }),
      ],
      plotBindings: [
        r(33, {
          storylineNodeId: "31",
          timelineEventId: "42",
          chapterId: "12",
          anchorStart: 0,
          anchorEnd: 2,
          anchorText: "风声",
          unknown: true,
        }),
      ],
    },
  };
}
const parse = (v) => parseBookJson(JSON.stringify(v)).book;
const graphKeys = [
  "storylines",
  "storylineRelations",
  "storylineNodes",
  "storylineNodeRelations",
  "plotBindings",
];
function check(r, owner, chapter) {
  for (const k of graphKeys)
    for (const row of r[k]) assert.equal(String(row.bookId), String(owner));
  const eq = (a, b) => assert.equal(String(a), String(b));
  eq(r.storylines[0].firstChapterId, chapter);
  eq(r.storylineNodes[0].chapterIds[0], chapter);
  eq(r.storylineNodes[0].characterIds[0], r.characters[0].id);
  eq(r.storylines[0].keyCharacterIds[0], r.characters[0].id);
  eq(r.storylineNodes[0].settingIds[0], r.worldSettings[0].id);
  eq(r.storylineNodeRelations[0].fromNodeId, r.storylineNodes[0].id);
  eq(r.storylineNodeRelations[0].toNodeId, r.storylineNodes[1].id);
  eq(r.storylineNodes[1].predecessorNodeIds[0], r.storylineNodes[0].id);
  eq(r.storylineNodes[0].successorNodeIds[0], r.storylineNodes[1].id);
  eq(r.storylineRelations[0].fromStorylineId, r.storylines[0].id);
  eq(r.storylineNodes[1].storylineId, r.storylines[1].id);
  eq(r.timelineEvents[0].storylineId, r.storylines[0].id);
  eq(r.plotBindings[0].storylineNodeId, r.storylineNodes[1].id);
  eq(r.plotBindings[0].timelineEventId, r.timelineEvents[0].id);
  eq(r.plotBindings[0].chapterId, chapter);
  assert.equal(r.storylineNodeRelations[0].style, "dot");
  assert.equal(r.storylineNodes[0].payload.unknown, "保留");
  assert.equal(r.plotBindings[0].unknown, true);
}
test("砚舟单书参考数据和旧入口往返，修改同名节点保留未知属性", () => {
  const data = sample(),
    b = parse(data);
  assert.equal(b.stories.storylineNodes.length, 2);
  assert.equal(b.cards.length, 3);
  const copy = JSON.parse(exportBookJson(b));
  for (const k of graphKeys)
    assert.deepEqual(copy.reference[k], data.reference[k]);
  b.stories.storylineNodes[1].title = "重逢";
  b.stories.storylineNodeRelations[0].description = "雨夜";
  const original = JSON.stringify(b);
  const saved = singleBook(b);
  assert.equal(JSON.stringify(b), original);
  const again = readTransfer(JSON.stringify(saved)).books[0];
  assert.equal(again.stories.storylineNodes[0].title, "初见");
  assert.equal(again.stories.storylineNodes[1].title, "重逢");
  assert.equal(again.stories.storylineNodeRelations[0].description, "雨夜");
  assert.equal(again.stories.storylineNodes[0].payload.unknown, "保留");
  check(saved.reference, 17, 12);
});
function archive(names) {
  const lib = initial();
  lib.books = names.map((n) => parse(sample(n)));
  lib.books.forEach((b, i) => (b.localBookId = i + 1));
  return exportArchive(lib);
}
function docs(bytes) {
  const p = unpack(bytes),
    table = JSON.parse(new TextDecoder().decode(p.files["idb/reference.json"]));
  return table.records.map(({ key, value }) => {
    const ch = p.lib.chapters.find((c) => String(c.bookId) === String(key));
    check(value, key, ch.id);
    return value;
  });
}
test("两本同编号单书合并为 ZIP，独立 SQLite 再导入，改动限当前作品", async () => {
  const bytes = archive(["甲", "乙"]);
  const rows = docs(bytes);
  assert.notEqual(rows[0].storylineNodes[0].id, rows[1].storylineNodes[0].id);
  const db = new DatabaseSync(":memory:");
  try {
    const p = prepareDatabase(bytes);
    db.exec([...databaseStatements(p.tables)].join(""));
    const sql = await readDatabase(async (q) => db.prepare(q).all(), p.assets);
    const { data } = importArchive(sql.bytes, "db");
    const book = data.books.find((b) => b.name === "乙");
    book.stories.storylineNodes[0].summary = "独立修改";
    const next = exportArchive(data, sql.bytes);
    const out = docs(next);
    assert.deepEqual(out[0].storylineNodes, rows[0].storylineNodes);
    assert.equal(out[1].storylineNodes[0].summary, "独立修改");
    const single = JSON.parse(exportBookJson(book));
    check(single.reference, single.book.id, single.chapters[0].id);
  } finally {
    db.close();
  }
});
test("跨批碰撞重排后所有原生故事线端点仍属本书", () => {
  const merged = combineArchives([archive(["A"]), archive(["B"])]);
  const rows = docs(merged.bytes ?? merged);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].storylines[0].payload.unread, "A");
  assert.equal(rows[1].storylines[0].payload.unread, "B");
  assert.deepEqual(rows[1].storylines[0].payload, {
    unread: "B",
    id: 1,
    chapterId: 12,
  });
});
test("拒绝串书、缺失端点和非法草稿，删节点级联清理，循环连线布局能结束", () => {
  for (const change of [
    (r) => (r.storylines[0].bookId = "3"),
    (r) => (r.storylineNodeRelations[0].toNodeId = "999"),
    (r) => (r.storylineNodes[0].chapterIds = ["777"]),
    (r) => (r.storylineNodes[0].characterIds = ["41"]),
    (r) => (r.storylineNodes[0].storylineId = "404"),
    (r) => (r.plotBindings[0].timelineEventId = "9"),
    (r) => (r.storylineNodes[1].id = 30),
    (r) => (r.storylineRelations[0].toStorylineId = "901"),
  ]) {
    const data = sample();
    change(data.reference);
    assert.throws(() => parse(data));
  }
  const b = parse(sample()),
    s = b.stories;
  s.storylineNodeRelations.push({ fromNodeId: "31", toNodeId: "30" });
  arrangeStories(s);
  const view = storyLayout(s.storylineNodes, 1, 320);
  assert.equal(view.cards.length, 2);
  assert.notEqual(view.cards[0].x, view.cards[1].x);
  assert.equal(removeLine(s, 21), false);
  removeNode(s, 31);
  assert.equal(removeLine(s, 21), true);
  const saved = parse(JSON.parse(exportBookJson(b)));
  assert.deepEqual(saved.stories.storylineNodes[0].successorNodeIds, []);
  assert.deepEqual(saved.stories.plotBindings, []);
  assert.deepEqual(saved.stories.storylineRelations, []);
  assert.deepEqual(saved.stories.storylineNodeRelations, []);
  const lib = initial();
  lib.books[0].stories = s;
  s.storylineNodes[0].positionX = "bad";
  assert.throws(() => decode(JSON.stringify(lib)), /故事线/);
});
test("本地新建关联不依赖章节顺序或角色名，导出后能继续关联", () => {
  const lib = initial(),
    b = lib.books[0],
    s = (b.stories = emptyStories());
  const l = newLine(s, "主线");
  s.storylines.push(l);
  const n = newNode(s, l.id);
  s.storylineNodes.push(n);
  n.title = "渡口";
  b.chapters[0].storyKey = "local:1";
  b.chapters.unshift({ ...b.chapters[0], storyKey: "local:2" });
  b.cards = [2, 1].map((i) => ({
    title: "同名",
    kind: "角色",
    content: "",
    removed: false,
    storyKey: "local:" + i,
  }));
  n.chapterIds = ["local:1"];
  n.characterIds = ["local:2"];
  const out = JSON.parse(exportBookJson(b));
  assert.equal(
    out.reference.storylineNodes[0].chapterIds[0],
    String(out.chapters[1].id),
  );
  assert.equal(
    out.reference.storylineNodes[0].characterIds[0],
    String(out.reference.characters[0].id),
  );
  assert.doesNotThrow(() => parse(JSON.parse(exportBookJson(parse(out)))));
  const old = exportArchive(lib);
  const loaded = importArchive(old, "batch");
  assert.doesNotThrow(() => exportArchive(loaded.data, old));
});
