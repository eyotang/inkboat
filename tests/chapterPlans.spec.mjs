import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chapter, initial, decode } from "../src/core/library.ts";
import { previewPlans, commitPlans } from "../src/core/chapterPlans.ts";
import { parseCall, executeBookTool } from "../src/core/bookTools.ts";
import { brief } from "../src/core/queue.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import { readTransfer, singleBook } from "../src/exchange/legacy.ts";
import {
  databaseStatements,
  prepareDatabase,
  readDatabase,
  verifyDatabase,
} from "../src/exchange/database.ts";
const row = {
  title: "远航",
  summary: "闻笛返航，才发现旧码头已被拆除。",
  beats: ["雾里传来汽笛", "掉头"],
  characters: ["阿笛"],
};
const args = {
  volumeId: "1",
  chapters: [row, { title: "港口", summary: "守夜人认出了她。" }],
};
function library() {
  const data = initial(),
    b = data.books[0];
  b.name = "灯塔";
  b.volumeNames = ["第一卷", "第二卷", "尾声"];
  b.chapters.push(chapter(2), {
    ...chapter(3),
    volume: "第二卷",
    body: "原文",
  });
  b.chapters[0].body = "开篇";
  b.cards.push({
    kind: "角色",
    title: "林笛",
    content: "",
    removed: false,
    character: { aliases: ["阿笛"] },
  });
  b.index = 2;
  return data;
}
function write(data, input = args) {
  const b = data.books[0];
  const next = previewPlans(b, b.cards, input);
  commitPlans(b, b.cards, input, next);
  return next;
}
test("章纲从卷尾空章开始，保留空章身份及跨卷选中项，连写简报带拍子与人物", () => {
  const data = library(),
    b = data.books[0],
    current = b.chapters[2],
    empty = b.chapters[1];
  const next = write(data);
  assert.deepEqual(
    next.planned.map((x) => [x.chapterNo, x.filledBlank]),
    [
      [2, true],
      [3, false],
    ],
  );
  assert.equal(b.chapters[1], empty);
  assert.equal(b.chapters[b.index], current);
  assert.equal(b.chapters[2].volume, "第一卷");
  const copy = decode(JSON.stringify(data)).books[0];
  const chapterInfo = JSON.parse(brief(copy.chapters[1]));
  assert.equal(chapterInfo.本章规划, row.summary);
  assert.deepEqual(chapterInfo.出场角色, row.characters);
  const dir = JSON.parse(
    executeBookTool(
      copy,
      copy.cards,
      parseCall("01", "read_book", { view: "chapters" }),
    ),
  );
  assert.equal(dir.目录[1].hasPlan, true);
  assert.equal(dir.目录[2].hasText, false);
  write(data, { volumeId: "3", chapters: [row] });
  assert.equal(b.chapters.at(-1).volume, "尾声");
  assert.equal(b.chapters[b.index], current);
});
test("仅使用连续的卷尾空章，跨过空白稿、富文本或旧规划时不回填前面的空位", () => {
  const data = library(),
    b = data.books[0];
  b.chapters[0].body = "";
  b.chapters[1].rich = { type: "doc", content: [{ type: "paragraph" }] };
  const plan = write(data);
  assert.equal(plan.planned[0].chapterNo, 3);
  assert.equal(write(data).planned[0].chapterNo, 5);
  assert.equal(b.chapters[0].title, "第1章");
  assert.equal(b.chapters[1].title, "第2章");
});
test("任一条写错、角色未采用、授权过期或章节正在连写，整批不写", () => {
  const data = library(),
    b = data.books[0],
    original = structuredClone(data);
  for (const bad of [
    [],
    [null],
    [{ ...row, summary: " " }],
    [{ ...row, title: "甲\n乙" }],
    [{ ...row, beats: Array(9).fill("拍子") }],
    [{ ...row, characters: Array(13).fill("人") }],
    [{ ...row, body: "正文" }],
    Array(21).fill(row),
  ]) {
    assert.throws(() =>
      parseCall("r", "plan_chapters", { volumeId: "1", chapters: bad }),
    );
  }
  const req = {
    ...args,
    chapters: [row, { ...row, characters: ["未见人物"] }],
  };
  assert.throws(() => write(data, req), /未见人物/);
  assert.throws(() => previewPlans(b, [], args), /人物表/);
  assert.deepEqual(data, original);
  const plan = previewPlans(b, b.cards, args);
  b.chapters[1].body = "刚刚写入";
  assert.throws(() => commitPlans(b, b.cards, args, plan), /变化/);
  b.chapters[1].body = "";
  b.chapters[1].step = { title: "第2章", volume: "第一卷", key: "" };
  assert.throws(() => write(data), /任务/);
  assert.equal(b.chapters.length, 3);
});
test("单书、全库和独立 SQLite 往返保留章纲、创建时间、拍子和出场人物，改纲不升正文版本", async () => {
  const data = library();
  write(data);
  const b = data.books[0],
    plan = b.chapters[1].prosePlan;
  const copy = readTransfer(JSON.stringify(singleBook(b))).books[0];
  assert.deepEqual(copy.chapters[1].prosePlan, plan);
  assert.equal(copy.chapters[2].created, b.chapters[2].created);
  const original = exportArchive(data),
    before = unpack(original);
  const input = importArchive(original, "round").data;
  assert.deepEqual(input.books[0].chapters[1].prosePlan, plan);
  input.books[0].chapters[1].prosePlan.summary = "改后的章纲";
  const saved = exportArchive(input, original),
    after = unpack(saved);
  assert.deepEqual(
    after.w.chapters.map((x) => x.localVersion),
    before.w.chapters.map((x) => x.localVersion),
  );
  assert.equal(
    after.lib.chapters.find((x) => x.title === row.title).summary,
    "改后的章纲",
  );
  const { tables, assets } = prepareDatabase(saved),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    const back = importArchive((await readDatabase(query, assets)).bytes, "db")
      .data.books[0];
    assert.deepEqual(back.chapters[1].prosePlan, {
      ...plan,
      summary: "改后的章纲",
    });
    assert.equal(back.chapters[2].created, b.chapters[2].created);
  } finally {
    db.close();
  }
  const opaque = { source: "other", version: 7 };
  const custom = unpack(original);
  custom.lib.chapters[0].planMeta = opaque;
  const unknown = pack(custom);
  const round = exportArchive(importArchive(unknown, "x").data, unknown);
  assert.deepEqual(unpack(round).lib.chapters[0].planMeta, opaque);
});
test("分组操作还原旧版参数，保留模型原始工具名与参数并拒绝混用字段", () => {
  const pairs = [
    [
      "save_draft",
      { kind: "outline", outlineId: "2", title: "补充", content: "北港" },
      "save_outline_draft",
    ],
    [
      "save_draft",
      { entity: "book", fields: { title: "北港" } },
      "save_creation_draft",
    ],
    [
      "save_draft",
      { kind: "new_chapter", title: "第1章", content: "定稿" },
      "save_new_chapter_draft",
    ],
    [
      "read_writing_resource",
      { action: "search", query: "夜航" },
      "search_writing_resources",
    ],
    [
      "read_writing_resource",
      { action: "read", id: "ref", version: 1 },
      "read_writing_resource",
    ],
    ["read_book", { entity: "character" }, "read_book"],
  ];
  for (const [name, args, atomic] of pairs) {
    const call = parseCall("a", name, args);
    assert.equal(call.name, atomic);
    assert.deepEqual(call.wire, { name, args });
  }
  for (const [name, args] of [
    ["read_book", { view: "chapters", entity: "character" }],
    ["read_book", { view: "references", fromChapter: 1 }],
    ["read_writing_resource", { action: "search", id: "ref", query: "甲" }],
    [
      "save_draft",
      {
        kind: "outline",
        title: "卷",
        outlineId: "3",
        content: "改",
        entity: "book",
      },
    ],
    [
      "save_draft",
      {
        kind: "skill",
        name: "甲",
        description: "乙",
        instructions: "指令",
        volumeId: "3",
      },
    ],
  ]) {
    assert.throws(() => parseCall("b", name, args));
  }
});
