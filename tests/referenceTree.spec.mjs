import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import {
  referenceActions,
  referenceBranches,
  visibleBranches,
  virtual,
} from "../src/core/referenceTree.ts";
import {
  referenceText,
  referencePrompt,
} from "../src/core/referenceTreeText.ts";
import { materialReferences } from "../src/core/materials.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { exportBookJson, parseBookJson } from "../src/exchange/bookTransfer.ts";
import {
  prepareDatabase,
  databaseStatements,
  readDatabase,
} from "../src/exchange/database.ts";

const index = (b) => JSON.parse(materialReferences(b, b.cards));
const transfer = (b) => parseBookJson(exportBookJson(b)).book;
const outline = (b) => referenceBranches(b, "大纲");
const world = (b) => referenceBranches(b, "设定");
const refPath = "idb/reference.json";
const native = (pkg) =>
  JSON.parse(new TextDecoder().decode(pkg.files[refPath]));
function fixture() {
  const data = initial();
  const b = data.books[0];
  const d = referenceActions(b, "大纲");
  const f = d.folder(),
    other = d.folder();
  d.rename(f, "第一卷");
  d.rename(other, "第二卷");
  const sub = d.folder(f);
  d.rename(sub, "港口");
  d.add(sub).title = "相遇";
  d.add(sub).title = "追逐";
  d.add(other).title = "回忆";
  const w = referenceActions(b, "设定");
  const left = w.folder(),
    right = w.folder();
  w.rename(left, "同名");
  w.rename(right, "同名");
  w.add(left).title = "南山";
  w.add(right).title = "北海";
  return data;
}
test("大纲层级、搜索、跨组重排及删除后废稿可恢复，Agent 共用卡片", () => {
  const data = fixture();
  const b = data.books[0],
    d = referenceActions(b, "大纲");
  const [top, child, other] = outline(b);
  assert.equal(child.depth, 1);
  assert.deepEqual(
    visibleBranches(outline(b), "", new Set([top.id])).map((f) => f.title),
    ["第一卷", "第二卷"],
  );
  assert.deepEqual(
    visibleBranches(outline(b), "追", new Set([top.id])).map((f) => f.title),
    ["第一卷", "港口"],
  );
  const [a, c] = child.items;
  d.reorder(c, a);
  assert.deepEqual(outline(b)[1].items, [c, a]);
  d.reorder(a, other.items[0]);
  assert.deepEqual(
    outline(b)[2].items.map((c) => c.title),
    ["相遇", "回忆"],
  );
  assert.equal(
    index(b).outlineNodes.find((r) => r.title === "相遇").parentId,
    other.id,
  );
  d.remove(top.id);
  assert.equal(c.removed, true);
  assert.equal(c.material.parentId, "0");
  assert.equal(a.removed, false);
  assert.equal(
    index(b).outlineNodes.some((r) => r.title === "追逐"),
    false,
  );
  const current = decode(JSON.stringify(data));
  const next = transfer(current.books[0]);
  next.cards.find((c) => c.title === "追逐").removed = false;
  assert.equal(outline(next)[0].id, virtual);
  assert.equal(outline(next)[0].items[0].title, "追逐");
});
test("旧设定卡支持旧分组、虚拟组与同名分组，分组变更逐项核对，不碰其他书", () => {
  const b = fixture().books[0],
    foreign = fixture().books[0];
  const changes = [];
  const w = referenceActions(b, "设定", (card, change) => {
    changes.push(card);
    change();
  });
  const old = {
    kind: "设定",
    removed: false,
    title: "山海",
    content: "原稿",
    world: { type: 1, group: "旧分组" },
  };
  b.cards.push(old);
  const [left, right, implicit] = world(b);
  const foreignItem = world(foreign)[0].items[0];
  w.reorder(foreignItem, left.id);
  assert.equal(foreignItem.world.group, "同名");
  w.rename(right.id, "新分组");
  assert.equal(left.items[0].world.group, "同名");
  assert.deepEqual(changes, [right.items[0]]);
  const pinned = w.rename(implicit.id, "新分组");
  assert.equal(old.material.groupId, pinned);
  w.remove(right.id);
  assert.equal(old.world.group, "新分组");
  assert.equal(right.items[0].world.group, "");
  assert.equal(right.items[0].removed, false);
  assert.equal(
    index(b).worldSettings.find((r) => r.name === "山海").groupId,
    pinned,
  );
  assert.equal(
    world(transfer(b)).find((r) => r.title === "新分组").items[0].content,
    "原稿",
  );
});
test("已导入 ZIP 的原分组改名、目录重排、删除与时间线链接经过 SQLite 和单书重开仍一致", async () => {
  const pkg = unpack(exportArchive(fixture())),
    table = native(pkg);
  const doc = table.records[0].value;
  const [g1, g2] = doc.worldSettingGroups;
  g1.unknown = { preserve: "一" };
  g2.unknown = { preserve: "二" };
  const first = doc.outlineNodes.find((r) => r.title === "相遇");
  first.extra = { keep: true };
  first.content = "<p><strong>初见</strong></p>";
  delete first.inkboatPlainHtml;
  doc.timelineEvents = [
    {
      id: 901,
      bookId: doc.bookId,
      title: "先行",
      settingIds: [String(doc.worldSettings[0].id)],
      timeOrder: 10,
      relatedEventIds: [],
    },
  ];
  pkg.files[refPath] = new TextEncoder().encode(JSON.stringify(table));
  const original = pack(pkg),
    data = importArchive(original, "one").data,
    b = data.books[0];
  const d = referenceActions(b, "大纲"),
    w = referenceActions(b, "设定");
  const [top, child, other] = outline(b),
    [left, right] = world(b);
  d.reorder(other.id, top.id);
  d.reorder(child.items[1], child.items[0]);
  d.rename(child.id, "旧港");
  w.reorder(right.id, left.id);
  w.rename(right.id, "水");
  w.reorder(right.items[0], left.items[0]);
  w.remove(right.id);
  const result = exportArchive(data, original);
  const updated = native(unpack(result)).records[0].value;
  assert.deepEqual(
    updated.worldSettingGroups.map((g) => g.unknown),
    [{ preserve: "一" }],
  );
  assert.deepEqual(
    updated.outlineNodes.find((r) => r.id === first.id),
    { ...first, sortNo: 2 },
  );
  const db = new DatabaseSync(":memory:");
  try {
    const tables = prepareDatabase(result);
    db.exec([...databaseStatements(tables.tables)].join(""));
    const sqlite = await readDatabase(
      async (q) => db.prepare(q).all(),
      tables.assets,
    );
    const edited = importArchive(result, "second").data.books[0];
    for (const next of [
      edited,
      importArchive(sqlite.bytes, "db").data.books[0],
      transfer(edited),
    ]) {
      assert.deepEqual(
        outline(next).map((f) => f.title),
        ["第二卷", "第一卷", "旧港"],
      );
      assert.deepEqual(
        outline(next)[2].items.map((c) => c.title),
        ["追逐", "相遇"],
      );
      assert.equal(referenceText(outline(next)[2].items[1]), "初见");
      assert.deepEqual(
        world(next)[0].items.map((c) => c.title),
        ["北海", "南山"],
      );
      const refs = index(next);
      assert.deepEqual(refs.timelineEvents[0].settingIds, [
        refs.worldSettings.find((r) => r.name === "南山").id,
      ]);
    }
  } finally {
    db.close();
  }
});
test("原有空文件夹和空设定分组被删除后不会在原包重开时复活", () => {
  const data = initial(),
    own = data.books[0];
  for (const k of ["大纲", "设定"]) referenceActions(own, k).folder();
  const bytes = exportArchive(data);
  const restored = importArchive(bytes, "origin").data,
    b = restored.books[0];
  referenceActions(b, "大纲").remove(outline(b)[0].id);
  referenceActions(b, "设定").remove(world(b)[0].id);
  const next = importArchive(exportArchive(restored, bytes), "next").data
    .books[0];
  assert.equal(outline(next)[0].id, virtual);
  assert.deepEqual(world(next), []);
});
test("正文提取保留原稿，按原提示词与用户编辑后的温度构建单项请求", () => {
  const c = {
    kind: "设定",
    title: "山",
    content: "<p>北&amp;西<br />东</p><p>南</p>",
    world: { type: 0 },
  };
  assert.equal(referenceText(c), "北&西\n东\n南");
  const p = referencePrompt(c, {
    "reference-polish.settingTask": {
      text: "简写{{名称说明}}",
      temperature: 0.55,
    },
  });
  assert.equal(p.temperature, 0.55);
  assert.ok(p.text.endsWith("【任务】简写（「山」，类别：地理位置）"));
  assert.equal(
    referenceText({ ...c, material: { plainHtml: true } }),
    c.content,
  );
});
import {
  editReference,
  simpleReference,
} from "../src/core/referenceTreeText.ts";
test("WangEditor 段落可直接输入，保留属性、加粗、实体和未编辑的段落，复杂图文留给源码编辑", () => {
  const sample =
    '<p style="color:red"><strong>东风</strong>西风&amp;🌔</p><p>行舟</p>';
  const card = { content: sample };
  assert.equal(simpleReference(card), true);
  assert.equal(editReference(card, "东南风西风&🌖\n行舟"), true);
  assert.equal(referenceText(card), "东南风西风&🌖\n行舟");
  card.content = sample;
  assert.equal(editReference(card, "东南风西风&🌔\n行舟"), true);
  assert.equal(card.content, sample.replace("东风", "东南风"));
  assert.equal(editReference(card, "东南风西风&🌔\n\n小船<号>\n行舟"), true);
  assert.equal(
    card.content,
    sample
      .replace("东风", "东南风")
      .replace("<p>行舟", "<p><br></p><p>小船&lt;号&gt;</p><p>行舟"),
  );
  card.content = '<p><img src="a.png"></p>';
  assert.equal(editReference(card, "文字"), false);
  assert.equal(card.content, '<p><img src="a.png"></p>');
});
