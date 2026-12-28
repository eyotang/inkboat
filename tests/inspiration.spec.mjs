import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { initial, decode, emptyShelf } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import {
  parseNote,
  tagTrigger,
  newInspiration,
  reviseInspiration,
  recentInspirations,
} from "../src/core/inspiration.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import { inspirationKey as key } from "../src/exchange/inspirations.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  loadIncrement,
  saveIncrement,
} from "../src/persistence/incremental.ts";
const saved = (data) => decode(JSON.stringify(data));
function source(rows) {
  const pkg = unpack(exportArchive(initial()));
  delete pkg.files["local-storage.json"];
  pkg.settings[key] = JSON.stringify(rows, null, 2);
  return pack(pkg);
}
const original = {
  id: -1,
  tag: "航线",
  content: "雾里\n传来两声汽笛。",
  isPinned: 1,
  createTime: "2026-01-05 15:00:01",
  updateTime: "2026-01-06 11:12:13",
  custom: { x: 42 },
};
const read = (bytes) => JSON.parse(unpack(bytes).settings[key]);

test("只解析首个井号标签，保留无标签换行，输入法选区和已有标签不重复提示", () => {
  assert.deepEqual(parseNote(" 远方\u00a0#船🚢  江面\n #归来  "), {
    tag: "船🚢",
    content: "远方 江面 #归来",
    value: "#船🚢 远方 江面 #归来",
  });
  assert.equal(parseNote(" 山#海\n  天 ").value, "山#海\n  天");
  assert.equal(parseNote("#雾").content, "");
  assert.deepEqual(tagTrigger("🚤 #航 尾", 5, 5), {
    from: 3,
    to: 5,
    query: "航",
  });
  assert.equal(tagTrigger("🚤 #航 尾", 4, 5), null);
  assert.equal(tagTrigger("船#雾", 3, 3), null);
  assert.equal(tagTrigger("#雾 #", 4, 4), null);
  assert.equal(tagTrigger("# #雾", 1, 1), null);
});

test("旧库载入只补空集合，跨书按更新时间取最近，排除废稿，保留原书对象", () => {
  const lib = initial();
  delete lib.inspirations;
  lib.books[0].cards.push({
    ...newInspiration("#旧 旧书"),
    sparkUpdated: 30,
    syncJot: true,
  });
  lib.books[0].jot = "#旧 旧书";
  const next = saved(lib);
  assert.deepEqual(next.inspirations, []);
  next.inspirations.push(
    { ...newInspiration("早期"), pinned: true, sparkUpdated: 10 },
    { ...newInspiration("废稿"), removed: true, sparkUpdated: 60 },
  );
  assert.equal(recentInspirations(next)[0], next.books[0].cards[0]);
  for (const bad of [
    null,
    {},
    [null],
    ...[
      { kind: "大纲" },
      { syncJot: false },
      { links: [] },
      { materialId: 1 },
      { sparkOrigin: {} },
      { sparkUpdated: -1 },
    ].map((fields) => [{ ...newInspiration("异常"), ...fields }]),
  ]) {
    assert.throws(() => saved({ ...next, inspirations: bad }));
  }
});
test("仅有便签的空书架可追加和增量恢复，修改便签不重写章节块", async () => {
  const data = initial();
  data.starterId = data.books[0].localBookId;
  data.inspirations.push(newInspiration("#海 远航"));
  const files = new Map(),
    disk = {
      fingerprint: (s) => createHash("sha256").update(s).digest("hex"),
      readText: async (k) => files.get(k),
      atomic: async (k, v) => files.set(k, v),
    };
  await saveIncrement(disk, "a", 0, JSON.stringify(data));
  reviseInspiration(data.inspirations[0], "#海 归航");
  assert.equal(
    (await saveIncrement(disk, "a", 1, JSON.stringify(data))).writes,
    0,
  );
  const a = decode(await loadIncrement(disk, "a", 0)),
    b = decode(await loadIncrement(disk, "a", 1));
  appendLibrary(a, b);
  appendLibrary(a, b);
  assert.ok(emptyShelf(a));
  assert.deepEqual(
    a.inspirations.map((c) => c.content),
    ["#海 远航", "#海 归航"],
  );
});

test("旧版灵感原包保留未编辑文本和未知字段，仅将更改写回所属批次，删除可撤销", () => {
  const bytes = source([original, { id: -2, content: "风" }]);
  const data = saved(importArchive(bytes, "春").data);
  const card = data.inspirations.find((c) => c.sparkOrigin.id === -1);
  assert.equal(card.content, "#航线 " + original.content);
  assert.equal(card.pinned, true);
  assert.equal(
    unpack(exportArchive(data, bytes)).settings[key],
    unpack(bytes).settings[key],
  );
  reviseInspiration(card, "#夜 夜航");
  card.pinned = false;
  data.inspirations.push(newInspiration("仅本地"));
  const out = read(exportArchive(data, bytes));
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], {
    ...original,
    content: "夜航",
    tag: "夜",
    isPinned: 0,
    updateTime: out[0].updateTime,
  });
  assert.notEqual(out[0].updateTime, original.updateTime);
  card.removed = true;
  assert.deepEqual(read(exportArchive(data, bytes)), [
    { id: -2, content: "风" },
  ]);
  card.removed = false;
  assert.equal(read(exportArchive(data, bytes))[0].content, "夜航");
  assert.deepEqual(read(bytes)[0], original);
});

test("本地新便签写回负编号，同包追加两次编辑互不覆盖，跨批同号重新分配", () => {
  const data = initial();
  data.inspirations.push(newInspiration("#灯塔 夜雾"), newInspiration("新稿"), {
    ...newInspiration("删掉"),
    removed: true,
  });
  const bytes = exportArchive(data);
  assert.deepEqual(
    read(bytes).map((n) => [n.id, n.tag, n.content]),
    [
      [-2, undefined, "新稿"],
      [-1, "灯塔", "夜雾"],
    ],
  );
  const one = importArchive(bytes, "A").data;
  appendLibrary(one, importArchive(bytes, "A").data);
  assert.notEqual(one.books[0].archive.batch, one.books[1].archive.batch);
  reviseInspiration(one.inspirations[2], "#灯塔 三声笛");
  const a = exportArchive({ ...one, index: 0 }, bytes),
    b = exportArchive({ ...one, index: 1 }, bytes);
  assert.equal(read(a)[1].content, "夜雾");
  assert.equal(read(b)[1].content, "三声笛");
  const rows = read(combineArchives([a, b]));
  assert.equal(new Set(rows.map((r) => r.id)).size, 4);
  assert.deepEqual(
    rows.map((r) => r.content),
    ["新稿", "夜雾", "新稿", "三声笛"],
  );
});
test("损坏、重号或来源错配阻止灵感读写", () => {
  for (const rows of [[original, original], [{ id: 1, tag: {} }], {}, [null]])
    assert.throws(() => importArchive(source(rows), "坏包"), /灵感/);
  const bytes = source([original]);
  const data = importArchive(bytes, "A").data;
  data.inspirations[0].sparkOrigin.id = -8;
  assert.throws(() => exportArchive(data, bytes), /原包缺少/);
});

test("旧版 SQLite 副本实读 app-settings 的全库灵感，修改后再写入另一个数据库", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { databaseStatements, prepareDatabase, readDatabase, verifyDatabase } =
    await import("../src/exchange/database.ts");
  async function throughDatabase(bytes) {
    const db = new DatabaseSync(":memory:");
    try {
      const { tables, assets } = prepareDatabase(bytes);
      db.exec([...databaseStatements(tables)].join(""));
      const query = async (sql) => db.prepare(sql).all();
      await verifyDatabase(query, tables);
      const row = db
        .prepare(
          "SELECT value FROM desktop_records WHERE namespace='app-settings' AND key=?",
        )
        .get(JSON.stringify(key));
      assert.deepEqual(JSON.parse(JSON.parse(row.value)), read(bytes));
      return (await readDatabase(query, assets)).bytes;
    } finally {
      db.close();
    }
  }
  const base = await throughDatabase(source([original]));
  const data = importArchive(base, "春").data;
  assert.equal(data.inspirations[0].content, "#航线 " + original.content);
  reviseInspiration(data.inspirations[0], "#夜航 亮灯");
  const out = await throughDatabase(exportArchive(data, base));
  const [note] = read(out);
  assert.equal(note.id, original.id);
  assert.equal(note.tag, "夜航");
  assert.equal(note.content, "亮灯");
  assert.deepEqual(note.custom, original.custom);
  assert.deepEqual(read(base), [original]);
});

test("仅独立标签的本书与共享便签经重启和改字保留，正文井号仍按首个解析并可删除", () => {
  const d = initial();
  const note = { ...newInspiration("海风"), tag: "船灯" };
  d.books[0].cards.push(note, newInspiration("#山 #云 雾"));
  d.inspirations.push({ ...note, tag: "共享签", content: "#正文 共享文" });
  const a = saved(d),
    [local, inline] = a.books[0].cards;
  assert.equal(local.tag, "船灯");
  assert.equal(a.inspirations[0].tag, "共享签");
  reviseInspiration(local, "新风");
  reviseInspiration(inline, "霜");
  reviseInspiration(a.inspirations[0], "#改 雪");
  const b = saved(a);
  assert.deepEqual(
    b.books[0].cards.map((c) => [c.content, c.tag]),
    [
      ["新风", "船灯"],
      ["霜", undefined],
    ],
  );
  assert.equal(b.inspirations[0].tag, "共享签");
});

test("旧格式另存共享灵感时独立标签和正文分列，不挤掉正文里的井号", () => {
  const data = initial();
  data.inspirations.push({ ...newInspiration("#岸 雾"), tag: "航线" });
  const [row] = read(exportArchive(data));
  assert.equal(row.tag, "航线");
  assert.equal(row.content, "#岸 雾");
});

import {
  independentTag,
  noteTags,
  setIndependentTag,
} from "../src/core/cards.ts";
test("独立签改成现有首个井号，保留两种来源，改签或清除仅影响独立签", () => {
  const lib = initial();
  const card = newInspiration("#甲 海港", "乙");
  lib.books[0].cards.push(card);
  setIndependentTag(card, "甲");
  const row = saved(lib).books[0].cards[0];
  assert.deepEqual(noteTags(row), ["甲"]);
  assert.equal(independentTag(row), "甲");
  reviseInspiration(row, "#乙 海港");
  assert.deepEqual(noteTags(row), ["甲", "乙"]);
  reviseInspiration(row, "#甲 海港");
  setIndependentTag(row, "");
  assert.equal(independentTag(row), "");
  assert.deepEqual(noteTags(row), ["甲"]);
  reviseInspiration(row, "海港");
  assert.equal(independentTag(row), "");
  assert.deepEqual(noteTags(row), [""]);
});
