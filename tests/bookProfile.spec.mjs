import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode, book, write } from "../src/core/library.ts";
import { catalogue, updatedAt } from "../src/core/catalog.ts";
import { profileDefaults, introRequest } from "../src/core/bookProfile.ts";
import { legacy, singleBook, readTransfer } from "../src/exchange/legacy.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";

test("作品简介与设定独立，单书 JSON 与旧版 ZIP 保存分类、标签和改后的简介", () => {
  const data = initial(),
    b = data.books[0];
  b.notes = "内部设定";
  b.profile = {
    ...profileDefaults(),
    intro: "公开简介",
    category: "科幻未来",
    created: 500,
    updated: 750,
  };
  const transfer = singleBook(b);
  assert.equal(transfer.book.intro, "公开简介");
  const copy = readTransfer(JSON.stringify(transfer)).books[0];
  assert.equal(copy.notes, b.notes);
  assert.deepEqual(copy.profile, b.profile);
  const raw = exportArchive(data);
  const next = importArchive(raw, "sample").data;
  assert.deepEqual(next.books[0].profile, b.profile);
  next.books[0].profile.intro = "新简介";
  next.books[0].profile.tags = ["太空"];
  const zip = exportArchive(next, raw);
  const again = importArchive(zip, "again").data.books[0];
  assert.equal(again.profile.intro, "新简介");
  assert.deepEqual(again.profile.tags, ["太空"]);
  b.profile.tags = [null];
  assert.throws(() => decode(JSON.stringify(data)), /作品信息/);
});

test("旧库元数据读入后未改的平台短名、旧人称与额外字段保持原样", async () => {
  const source = {
    id: 9,
    title: "海",
    intro: "临港",
    platform: "番茄",
    perspective: "first",
    category: "海洋",
    tags: ["渔村"],
    unknown: { extra: 1 },
  };
  const data = await legacy(async (sql) => {
    if (sql.includes("quick_check")) return [{ quick_check: "ok" }];
    if (sql.includes("FROM local_books "))
      return [{ id: 9, title: source.title, payload: JSON.stringify(source) }];
    return [];
  }, "test");
  const b = data.books[0];
  assert.equal(b.profile.platform, "番茄小说");
  assert.equal(b.profile.perspective, "第一人称");
  b.profile.intro = "修改";
  const result = singleBook(b).book;
  assert.deepEqual(result.unknown, source.unknown);
  assert.equal(result.platform, "番茄");
  assert.equal(result.perspective, "first");
  assert.equal(result.intro, "修改");
});

test("排序、计数、标签匹配与写入时间不改变原书顺序", () => {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2 });
  data.books[0].profile = {
    ...profileDefaults(),
    tags: ["热门"],
    created: 100,
  };
  data.books[1].profile = {
    ...profileDefaults(),
    tags: ["海岛"],
    created: 300,
  };
  write(data.books[0].chapters[0], "合成", new Date(500));
  assert.equal(updatedAt(data.books[0]), 500);
  const list = (sort, q = "") =>
    catalogue(
      data,
      q,
      null,
      sort,
      (b) => b.name,
      (b) => b.chapters[0].body.length,
    );
  for (const [sort, first] of [
    ["最近更新", 1],
    ["最早更新", 2],
    ["最新创建", 2],
    ["书名顺序", 1],
    ["字数最多", 1],
    ["字数最少", 2],
  ])
    assert.equal(list(sort).groups[0].rows[0].book.localBookId, first);
  assert.equal(list("字数最多", "热门").total, 1);
  assert.equal(data.books[0].localBookId, 1);
});

test("简介按场景读取指令和温度，生成仅带书目信息，润色才附原简介", () => {
  const p = { ...profileDefaults(), intro: "原简介", category: "都市高武" };
  const generate = introRequest("潮声", p, false, {
    "book-intro.generateTask": { text: "拟简介", temperature: 0.6 },
  });
  assert.ok(generate.input.includes("拟简介"));
  assert.ok(!generate.input.includes("原简介"));
  assert.equal(generate.temperature, 0.6);
  assert.ok(introRequest("潮声", p, true, {}).input.includes("原简介"));
});

test("Agent 建书的叙述口吻和自由读者说明经单书与全库交换保留，手动改读者时更新",()=>{
  const lib=initial(), b=lib.books[0];
  b.profile={...profileDefaults(),audience:"pub",audienceText:"海洋小说读者",voice:"克制的短句"};
  const packet=singleBook(b);
  assert.equal(packet.book.audience,"海洋小说读者");
  assert.equal(packet.book.voice,"克制的短句");
  const read=readTransfer(JSON.stringify(packet)).books[0];
  assert.equal(read.profile.audienceText,"海洋小说读者");
  assert.equal(read.profile.voice,"克制的短句");
  const zip=importArchive(exportArchive(lib),"profile").data.books[0];
  assert.equal(zip.profile.voice,"克制的短句");
  assert.equal(zip.profile.audienceText,"海洋小说读者");
  zip.profile.audience="female";
  delete zip.profile.audienceText;
  assert.equal(singleBook(zip).book.audience,"female");
  b.profile.voice=42;
  assert.throws(()=>decode(JSON.stringify(lib)),/作品信息/);
});
