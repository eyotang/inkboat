import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chapter, decode, initial, volumeOrder } from "../src/core/library.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import {
  applyMaterial,
  prepareMaterial,
  prepareOutline,
  materialReferences,
  materialText,
  materialVolumes,
  pinMaterial,
} from "../src/core/materials.ts";
import {
  materialKinds,
  parseMaterial,
  validMaterial,
} from "../src/core/materialContract.ts";
import { appendLibrary } from "../src/core/identity.ts";
import {
  renameSection,
  sectionAt,
  recycleSection,
  restoreSection,
} from "../src/core/sections.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
import { exportBookJson, parseBookJson } from "../src/exchange/bookTransfer.ts";

const read = (owner, name = "read_references", args = {}) => {
  const call = parseCall("s", name, args);
  return { call, result: executeBookTool(owner, owner.cards, call) };
};
const ready = (owner) => [read(owner, "list_chapters"), read(owner)];
const refs = (owner) => JSON.parse(materialReferences(owner, owner.cards));
const save = (b, entity, fields, targetId) => {
  const call = parseCall("s", "save_creation_draft", {
    entity,
    fields,
    ...(targetId ? { targetId } : {}),
  });
  const draft = prepareMaterial(b, b.cards, call.args, ready(b));
  assert.ok(validMaterial(draft));
  return applyMaterial(b, b.cards, draft).appliedEntityId;
};
const record = (material) => ({
  time: 1,
  task: "写作对话",
  model: "fixture",
  applied: false,
  turn: { thread: "a", question: "q", material },
  output: materialText(material),
});
function sample() {
  const data = initial(),
    b = data.books[0];
  const make = (...args) => save(b, ...args);
  const vid = make("volume", { title: "雾港", summary: "初稿" });
  make("volume", { title: "雨港", summary: "旧人重逢" }, vid);
  const dir = make("outline", { title: "分卷", nodeType: "目录" });
  const outline = make("outline", {
    title: "海上",
    content: "浪",
    parentId: dir,
  });
  const edited = prepareOutline(
    b,
    b.cards,
    { outlineId: outline, title: "海风", content: "<海>&浪\n\n新" },
    ready(b),
  );
  applyMaterial(b, b.cards, edited);
  const hero = make("character", {
    name: "舟",
    gender: "男",
    role: "protagonist",
    aliases: ["小舟", "舟", " 小舟 ", ""],
  });
  make("character", { ability: "控潮", voice: "温和" }, hero);
  const visitor = make("character", { name: "舟", role: "配角" });
  const bond = make("character_relation", {
    fromId: hero,
    toId: visitor,
    relationType: "friend",
    label: "同伴",
  });
  make("character_relation", { relationType: "enemy", label: "反目" }, bond);
  const place = make("world_setting", {
    name: "渔港",
    type: "地理位置",
    relatedChapterIds: ["1"],
  });
  make("world_setting", { detail: "老城 <码头>" }, place);
  const main = make("storyline", {
    title: "重逢",
    firstChapterId: "1",
    keyCharacterIds: [hero],
  });
  make("storyline", { summary: "雨夜相逢", importance: 4 }, main);
  const other = make("storyline", { title: "避雨", lineType: "branch" });
  const edge = make("storyline_relation", {
    fromStorylineId: main,
    toStorylineId: other,
  });
  make("storyline_relation", { strength: 5, description: "引出" }, edge);
  const first = make("storyline_node", {
    title: "船票",
    storylineId: main,
    characterIds: [hero],
    settingIds: [place],
    chapterIds: ["1"],
  });
  make("storyline_node", { status: "active" }, first);
  const second = make("storyline_node", { title: "上船", storylineId: other });
  const path = make("storyline_node_relation", {
    fromNodeId: first,
    toNodeId: second,
    relationType: "cause",
  });
  make("storyline_node_relation", { strength: 2, description: "催促" }, path);
  const a = make("timeline_event", { title: "启程", timeOrder: 25 });
  const e = make("timeline_event", {
    title: "重逢",
    storylineId: main,
    chapterId: "1",
    relatedEventIds: [a],
    characterIds: [visitor],
    settingIds: [place],
  });
  make(
    "timeline_event",
    { summary: "对峙", conflictLevel: 5, note: "手记" },
    e,
  );
  const binding = make("plot_binding", {
    chapterId: "1",
    storylineNodeId: first,
    timelineEventId: e,
  });
  make("plot_binding", { anchorLabel: "念白", note: "雨" }, binding);
  return data;
}
function verify(owner) {
  const d = refs(owner);
  assert.equal(materialVolumes(owner)[1].summary, "旧人重逢");
  assert.equal(volumeOrder(owner)[1], "雨港");
  const [folder, outline] = d.outlineNodes;
  assert.equal(folder.nodeType, 0);
  assert.equal(outline.parentId, folder.id);
  assert.equal(outline.content, "<海>&浪\n\n新");
  const [hero, visitor] = d.characters;
  assert.equal(hero.ability, "控潮");
  assert.equal(hero.gender, 1);
  assert.deepEqual(hero.aliases, ["小舟"]);
  assert.equal(visitor.role, 1);
  assert.equal(d.characterRelations[0].relationType, "enemy");
  assert.equal(d.characterRelations[0].fromId, Number(hero.id));
  assert.equal(d.characterRelations[0].toId, Number(visitor.id));
  const [place] = d.worldSettings;
  assert.deepEqual(place.relatedChapterIds, ["1"]);
  assert.equal(place.detail, "老城 <码头>");
  const [main, other] = d.storylines;
  assert.deepEqual(main.keyCharacterIds, [hero.id]);
  assert.equal(main.firstChapterId, "1");
  assert.equal(main.importance, 4);
  assert.equal(d.storylineRelations[0].toStorylineId, other.id);
  assert.equal(d.storylineRelations[0].strength, 5);
  const [first, second] = d.storylineNodes;
  assert.equal(first.status, "active");
  assert.deepEqual(first.characterIds, [hero.id]);
  assert.deepEqual(first.settingIds, [place.id]);
  assert.deepEqual(first.chapterIds, ["1"]);
  assert.equal(d.storylineNodeRelations[0].toNodeId, second.id);
  assert.equal(d.storylineNodeRelations[0].strength, 2);
  const [a, e] = d.timelineEvents;
  assert.equal(a.timeOrder, 25);
  assert.equal(e.timeOrder, 35);
  assert.equal(e.conflictLevel, 5);
  assert.equal(e.storylineId, main.id);
  assert.equal(e.chapterId, "1");
  assert.deepEqual(e.relatedEventIds, [a.id]);
  assert.deepEqual(e.characterIds, [visitor.id]);
  assert.deepEqual(e.settingIds, [place.id]);
  assert.equal(d.plotBindings[0].storylineNodeId, first.id);
  assert.equal(d.plotBindings[0].timelineEventId, e.id);
  assert.equal(d.plotBindings[0].anchorLabel, "念白");
}
test("11 种创作资料的新增与局部修改、同名人物、章节关联和单书 JSON 往返", () => {
  assert.equal(materialKinds.length, 11);
  const data = sample();
  verify(decode(JSON.stringify(data)).books[0]);
  const before = structuredClone(data);
  const text = exportBookJson(data.books[0]);
  assert.deepEqual(data, before);
  const native = JSON.parse(text);
  assert.equal(
    native.reference.outlineNodes[1].content,
    "<p>&lt;海&gt;&amp;浪</p><p><br></p><p>新</p>",
  );
  assert.equal(
    native.reference.worldSettings[0].detail,
    "<p>老城 &lt;码头&gt;</p>",
  );
  verify(parseBookJson(text).book);
  delete native.inkboat;
  const reloaded = parseBookJson(JSON.stringify(native)).book;
  verify(reloaded);
  verify(parseBookJson(exportBookJson(reloaded)).book);
});
test("空分卷及完整创作资料跨 ZIP、旧版 SQLite、单书重导不串编号", async () => {
  const first = sample(),
    bytes = exportArchive(first);
  const { data } = importArchive(bytes, "first");
  verify(data.books[0]);
  const db = new DatabaseSync(":memory:");
  try {
    const p = prepareDatabase(exportArchive(data, bytes));
    db.exec([...databaseStatements(p.tables)].join(""));
    const sql = await readDatabase(async (q) => db.prepare(q).all(), p.assets);
    const second = importArchive(sql.bytes, "db").data;
    verify(second.books[0]);
    verify(parseBookJson(exportBookJson(second.books[0])).book);
    const b = second.books[0],
      v = materialVolumes(b)[1];
    save(b, "volume", { summary: "更新后的卷纲" }, v.volumeId);
    const saved = exportArchive(second, sql.bytes);
    assert.equal(unpack(saved).lib.volumes[1].summary, "更新后的卷纲");
  } finally {
    db.close();
  }
});
test("禁止未读、跨作品、跨版本候选和伪造引用，合并后重排本书编号", () => {
  const l = initial(),
    owner = l.books[0];
  const id = save(owner, "character", { name: "冉", age: "24" });
  const args = { entity: "character", targetId: id, fields: { age: "25" } };
  assert.throws(() => prepareMaterial(owner, owner.cards, args, []), /读取/);
  const steps = [
    read(owner, "read_book", { view: "references", entity: "character" }),
  ];
  const d = prepareMaterial(owner, owner.cards, args, steps);
  owner.runs.push(record(d));
  assert.throws(
    () => applyMaterial({ ...owner, localBookId: 2 }, owner.cards, d),
    /本书/,
  );
  assert.throws(() => applyMaterial(owner, [], d));
  assert.throws(() =>
    applyMaterial(owner, owner.cards, { ...d, declined: true }),
  );
  assert.throws(() =>
    prepareMaterial(
      owner,
      owner.cards,
      {
        entity: "plot_binding",
        fields: { chapterId: "1", timelineEventId: "1" },
      },
      ready(owner),
    ),
  );
  assert.throws(
    () =>
      prepareMaterial(
        owner,
        owner.cards,
        {
          entity: "world_setting",
          fields: { name: "海", relatedChapterIds: ["1"] },
        },
        steps,
      ),
    /目录/,
  );
  const bad = structuredClone(l);
  bad.books[0].runs[0].turn.material.bookId = 2;
  assert.throws(() => decode(JSON.stringify(bad)));
  const merged = initial();
  appendLibrary(merged, decode(JSON.stringify(l)));
  const b = merged.books[1],
    candidate = b.runs[0].turn.material;
  assert.equal(candidate.bookId, b.localBookId);
  applyMaterial(b, b.cards, candidate);
  assert.equal(b.cards[0].character.age, "25");
  owner.cards[0].character.age = "30";
  assert.throws(() => prepareMaterial(owner, owner.cards, args, steps), /变化/);
  assert.throws(() => applyMaterial(owner, owner.cards, d), /变化/);
  assert.equal(owner.cards[0].character.age, "30");
});
test("限制非正文大纲修改、上级循环、重复人物关系和自连，不回传废稿和未核对卡", () => {
  const b = initial().books[0];
  const dir = save(b, "outline", { title: "甲", nodeType: 0 });
  const child = save(b, "outline", { title: "乙", nodeType: 0, parentId: dir });
  assert.throws(
    () =>
      prepareOutline(
        b,
        b.cards,
        { outlineId: dir, title: "甲", content: "一" },
        ready(b),
      ),
    /目录/,
  );
  assert.throws(() => save(b, "outline", { parentId: child }, dir), /循环/);
  assert.throws(() => save(b, "outline", { nodeType: 1 }, dir), /类型/);
  const from = save(b, "character", { name: "甲" }),
    to = save(b, "character", { name: "乙" });
  save(b, "character_relation", { fromId: from, toId: to });
  assert.throws(
    () => save(b, "character_relation", { fromId: to, toId: from }),
    /已存在/,
  );
  assert.throws(
    () => save(b, "character_relation", { fromId: to, toId: to }),
    /自身/,
  );
  b.cards.push(
    { kind: "角色", title: "禁回传", content: "禁回传", removed: true },
    {
      kind: "设定",
      title: "禁回传",
      content: "禁回传",
      removed: false,
      referenceId: 4,
    },
  );
  assert.ok(!materialReferences(b, b.cards.slice(0, -1)).includes("禁回传"));
  for (const fields of [
    { name: "乙", gender: 7 },
    { name: "甲", groupId: 2 },
    { name: "甲", unknown: "内容" },
    { name: "甲", aliases: [1] },
  ])
    assert.throws(() => parseMaterial({ entity: "character", fields }));
  assert.throws(() =>
    parseMaterial({
      entity: "character",
      fields: { name: "甲" },
      appliedEntityId: "1",
    }),
  );
});
test("卷纲跟随改名、回收和恢复，复用卷名后不会覆盖新卷纲", () => {
  const b = initial().books[0];
  save(b, "volume", { title: "旧名", summary: "旧纲" });
  assert.equal(renameSection(b, sectionAt(b, "volume", 1), "同名"), "");
  const original = sectionAt(b, "volume", 1);
  assert.equal(recycleSection(b, original), "");
  save(b, "volume", { title: "同名", summary: "新纲" });
  assert.equal(restoreSection(b, original), true);
  const rows = materialVolumes(b);
  assert.equal(rows.find((v) => v.标题 === "同名").summary, "新纲");
  assert.equal(rows.find((v) => v.标题 === "同名（恢复）").summary, "旧纲");
});
test("仅在候选持久化时固定重名目标，旧手写卡片换序仍可定位，章节换序阻止误绑", () => {
  const data = initial(),
    b = data.books[0];
  for (let i = 0; i < 2; i++)
    b.cards.push({
      kind: "角色",
      title: "同名",
      content: "同一段文字",
      removed: false,
    });
  b.chapters.push({ ...chapter(1), title: b.chapters[0].title });
  const documents = refs(b),
    id = documents.characters[1].id;
  assert.notEqual(id, documents.characters[0].id);
  const first = prepareMaterial(
    b,
    b.cards,
    { entity: "character", targetId: id, fields: { age: "十八" } },
    ready(b),
  );
  const second = prepareMaterial(
    b,
    b.cards,
    {
      entity: "world_setting",
      fields: { name: "废墟", relatedChapterIds: ["1"] },
    },
    ready(b),
  );
  assert.equal(b.cards[0].materialId, undefined);
  assert.equal(b.chapters[0].storyKey, undefined);
  pinMaterial(b, b.cards, first);
  pinMaterial(b, b.cards, second);
  assert.ok(b.chapters[0].storyKey);
  b.runs.push(record(first), record(second));
  const replay = decode(JSON.stringify(data)).books[0];
  replay.cards.reverse();
  replay.chapters.reverse();
  const [target, link] = replay.runs.map((r) => r.turn.material);
  applyMaterial(replay, replay.cards, target);
  assert.equal(replay.cards[0].character.age, "十八");
  assert.equal(replay.cards[1].character, undefined);
  assert.throws(() => applyMaterial(replay, replay.cards, link), /变化/);
});
test("导入的旧人物只修改所选字段，资料编号、未知扩展与未填写的位置不变", () => {
  const source = {
    version: 1,
    book: { id: 4, title: "旧作" },
    volumes: [{ bookId: "4", id: 5, title: "一" }],
    chapters: [
      { bookId: "4", id: 6, volumeId: "5", title: "初遇", textContent: "旧稿" },
    ],
    reference: {
      characters: [
        {
          id: 77,
          bookId: "4",
          name: "林",
          age: "20",
          custom: { text: "保留" },
        },
        { id: 88, bookId: "4", name: "白" },
      ],
      characterRelations: [
        {
          id: 99,
          bookId: "4",
          fromId: 77,
          toId: 88,
          label: "认识",
          relationType: "friend",
          custom: "保留",
        },
      ],
      worldSettings: [
        { id: 101, bookId: "4", name: "港口", relatedChapterIds: [6] },
      ],
    },
  };
  const b = parseBookJson(JSON.stringify(source)).book;
  save(b, "character", { age: "21" }, "77");
  save(b, "character_relation", { label: "故友" }, "99");
  const next = JSON.parse(exportBookJson(b)).reference;
  assert.deepEqual(next.characters[0], {
    ...source.reference.characters[0],
    age: "21",
  });
  assert.deepEqual(next.characterRelations[0], {
    ...source.reference.characterRelations[0],
    label: "故友",
  });
  assert.deepEqual(next.worldSettings[0].relatedChapterIds, [6]);
});
test("时间顺序变更时，事件和章节引用仍关联原对象", () => {
  const data = sample(),
    b = data.books[0],
    event = refs(b).timelineEvents[1];
  save(b, "timeline_event", { timeOrder: 5 }, event.id);
  for (const owner of [
    b,
    parseBookJson(exportBookJson(b)).book,
    importArchive(exportArchive(data), "archive").data.books[0],
  ]) {
    const d = refs(owner);
    const [e, later] = d.timelineEvents;
    assert.equal(e.title, "重逢");
    assert.equal(e.timeOrder, 5);
    assert.deepEqual(e.relatedEventIds, [later.id]);
    assert.equal(d.plotBindings[0].timelineEventId, e.id);
    assert.equal(e.chapterId, "1");
  }
});
function archiveWithReferences(reference) {
  const payload = unpack(exportArchive(initial()));
  const value = { bookId: "1", version: 1, ...reference };
  payload.files["idb/reference.json"] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-reference",
      store: "book-reference",
      records: [{ key: "1", value }],
    }),
  );
  return pack(payload);
}
test("原库角色编号与单书重排后的编号碰撞时，修改同名人物及关系仍指向正确行", () => {
  const bytes = archiveWithReferences({
    characters: [
      { id: 2, bookId: "1", name: "舟" },
      { id: 9, bookId: "1", name: "舟" },
    ],
    characterRelations: [
      {
        id: 12,
        bookId: "1",
        fromId: 2,
        toId: 9,
        label: "相识",
        relationType: "friend",
      },
    ],
  });
  const b = importArchive(bytes, "src").data.books[0];
  save(b, "character", { age: "30" }, "2");
  save(b, "character_relation", { label: "旅伴" }, "12");
  const serialized = exportBookJson(b),
    a = parseBookJson(serialized).book;
  const [first, second] = refs(a).characters;
  assert.equal(first.id, "1");
  assert.equal(second.id, "2");
  assert.equal(first.age, "30");
  assert.equal(second.age, "");
  save(a, "character", { age: "35" }, second.id);
  const link = refs(a).characterRelations[0];
  save(a, "character_relation", { relationType: "enemy" }, link.id);
  const output = refs(parseBookJson(exportBookJson(a)).book);
  assert.deepEqual(
    output.characters.map((c) => c.age),
    ["30", "35"],
  );
  assert.equal(output.characterRelations[0].label, "旅伴");
  assert.equal(output.characterRelations[0].relationType, "enemy");
  assert.equal(
    output.characterRelations[0].fromId,
    Number(output.characters[0].id),
  );
  assert.equal(
    output.characterRelations[0].toId,
    Number(output.characters[1].id),
  );
});
test("旧库重名分组按真实编号选取，同名目录重排和恢复后不误绑", () => {
  const rows = (ids, title) => ids.map((id) => ({ bookId: "1", id, title }));
  const bytes = archiveWithReferences({
    characterGroups: rows([41, 42], "同名组"),
    worldSettingGroups: rows([61, 62], "同名组"),
    characters: [{ id: 1, bookId: "1", name: "甲", groupId: "42" }],
    worldSettings: [{ id: 2, bookId: "1", name: "城", groupId: "61" }],
    outlineNodes: [
      { id: 3, bookId: "1", title: "目录", nodeType: 0, parentId: "0" },
      {
        id: 4,
        bookId: "1",
        title: "目录",
        nodeType: 0,
        parentId: "0",
        extra: { preserve: 1 },
      },
      {
        id: 5,
        bookId: "1",
        title: "章纲",
        nodeType: 1,
        parentId: "4",
        content: "甲",
        inkboatRemoved: true,
      },
      {
        id: 6,
        bookId: "1",
        title: "章纲",
        nodeType: 1,
        parentId: "3",
        content: "乙",
      },
    ],
  });
  const data = importArchive(bytes, "old").data,
    b = data.books[0];
  assert.equal(refs(b).characters[0].groupId, "42");
  assert.equal(refs(b).worldSettings[0].groupId, "61");
  assert.equal(
    refs(b).outlineNodes.some((r) => r.id === "5"),
    false,
  );
  assert.throws(() => save(b, "outline", { title: "旧条目" }, "5"));
  save(b, "character", { groupId: "41" }, "1");
  save(b, "world_setting", { groupId: "62" }, "2");
  save(b, "outline", { title: "二卷" }, "4");
  b.cards.find((c) => c.referenceId === 5).removed = false;
  b.cards.reverse();
  const saved = exportArchive(data, bytes);
  const doc = JSON.parse(
    new TextDecoder().decode(unpack(saved).files["idb/reference.json"]),
  ).records[0].value;
  assert.equal(doc.outlineNodes.find((n) => n.id === 4).extra.preserve, 1);
  assert.equal(doc.outlineNodes.find((n) => n.id === 5).parentId, "4");
  for (const owner of [
    importArchive(saved, "new").data.books[0],
    parseBookJson(exportBookJson(b)).book,
  ]) {
    const d = refs(owner);
    assert.equal(d.characterGroups.length, 2);
    assert.equal(d.worldSettingGroups.length, 2);
    assert.equal(d.characters[0].groupId, d.characterGroups[0].id);
    assert.equal(d.worldSettings[0].groupId, d.worldSettingGroups[1].id);
    assert.equal(
      d.outlineNodes.find((n) => n.content === "甲").parentId,
      d.outlineNodes.find((n) => n.title === "二卷").id,
    );
  }
});
test("外部单书的缺失章节、错位角色、重复大纲编号和循环目录须在导入时发现", () => {
  const raw = JSON.parse(exportBookJson(sample().books[0]));
  delete raw.inkboat;
  for (const mutate of [
    (r) => (r.worldSettings[0].relatedChapterIds = ["800"]),
    (r) => (r.timelineEvents[0].chapterId = "800"),
    (r) => (r.timelineEvents[0].characterIds = ["800"]),
    (r) => (r.outlineNodes[0].parentId = String(r.outlineNodes[0].id)),
    (r) => (r.outlineNodes[1].parentId = "800"),
    (r) => (r.outlineNodes[1].id = r.outlineNodes[0].id),
  ]) {
    const copy = structuredClone(raw);
    mutate(copy.reference);
    assert.throws(() => parseBookJson(JSON.stringify(copy)));
  }
});
test("两批完全相同的资料编号合并 SQLite 后，一书改动不影响另一本的字段或引用", async () => {
  const { combineArchives } = await import("../src/exchange/combine.ts");
  const raw = exportArchive(sample()),
    bytes = combineArchives([raw, raw]);
  const db = new DatabaseSync(":memory:");
  try {
    const p = prepareDatabase(bytes);
    db.exec([...databaseStatements(p.tables)].join(""));
    const sql = await readDatabase(async (q) => db.prepare(q).all(), p.assets);
    const { data } = importArchive(sql.bytes, "both");
    const [a, b] = data.books;
    verify(a);
    verify(b);
    const old = refs(a),
      next = refs(b);
    for (const collection of [
      "characters",
      "characterRelations",
      "outlineNodes",
      "worldSettings",
      "timelineEvents",
      "storylines",
      "storylineNodes",
      "plotBindings",
      "storylineNodeRelations",
      "storylineRelations",
    ]) {
      const known = new Set(old[collection].map((row) => row.id));
      assert.ok(next[collection].every((row) => !known.has(row.id)));
    }
    assert.throws(() =>
      save(b, "outline", { content: "错书" }, old.outlineNodes[1].id),
    );
    assert.throws(() =>
      save(
        b,
        "timeline_event",
        { characterIds: [old.characters[0].id] },
        next.timelineEvents[0].id,
      ),
    );
    save(b, "world_setting", { detail: "仅此书" }, next.worldSettings[0].id);
    save(b, "plot_binding", { anchorLabel: "仅此书" }, next.plotBindings[0].id);
    const restored = importArchive(
      exportArchive(data, sql.bytes),
      "fresh",
    ).data;
    verify(restored.books[0]);
    const changed = refs(restored.books[1]);
    assert.equal(changed.worldSettings[0].detail, "仅此书");
    assert.equal(changed.plotBindings[0].anchorLabel, "仅此书");
    assert.equal(
      changed.plotBindings[0].timelineEventId,
      changed.timelineEvents[1].id,
    );
    assert.deepEqual(changed.worldSettings[0].relatedChapterIds, ["1"]);
  } finally {
    db.close();
  }
});
test("旧分卷修改后删除，重用其卷名并写入另一卷纲，导出不改变工作区，恢复时各归其卷", () => {
  const data = initial();
  save(data.books[0], "volume", { title: "潮汐", summary: "旧纲" });
  const raw = exportArchive(data);
  const source = importArchive(raw, "first").data,
    b = source.books[0];
  save(b, "volume", { summary: "旧纲第二稿" }, "2");
  assert.equal(recycleSection(b, sectionAt(b, "volume", 1)), "");
  save(b, "volume", { title: "潮汐", summary: "全新卷纲" });
  const snapshot = JSON.stringify(source);
  const saved = exportArchive(source, raw);
  assert.equal(JSON.stringify(source), snapshot);
  const reopened = importArchive(saved, "second").data.books[0];
  assert.equal(reopened.sectionTrash.length, 1);
  assert.equal(restoreSection(reopened, reopened.sectionTrash[0]), true);
  const rows = materialVolumes(reopened);
  assert.equal(rows.find((r) => r.标题 === "潮汐").summary, "全新卷纲");
  assert.equal(
    rows.find((r) => r.标题 === "潮汐（恢复）").summary,
    "旧纲第二稿",
  );
});
test("同名作品和同名卷章的已读编号不能在另一书修改卷纲或建立章节关联", () => {
  const a = initial().books[0],
    b = initial().books[0];
  b.localBookId = 2;
  const directory = [read(a, "list_chapters")];
  for (const args of [
    { entity: "volume", targetId: "1", fields: { summary: "另一书" } },
    {
      entity: "world_setting",
      fields: { name: "场景", relatedChapterIds: ["1"] },
    },
  ])
    assert.throws(
      () => prepareMaterial(b, b.cards, args, directory),
      /不属于本书/,
    );
});
