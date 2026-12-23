import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { decode, initial } from "../src/core/library.ts";
import { profileDefaults } from "../src/core/bookProfile.ts";
import { writingTags } from "../src/core/writingTags.ts";
import { legacy, readTransfer, singleBook } from "../src/exchange/legacy.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import {
  databaseStatements,
  prepareDatabase,
  readDatabase,
} from "../src/exchange/database.ts";

const original = "  海港，迷失  短篇,渡船\n回声  ";
const normalized = ["海港", "迷失", "短篇", "渡船", "回声"];
function imported(meta = {}) {
  const packet = singleBook(initial().books[0]);
  packet.book = { id: packet.book.id, title: "潮声", ...meta };
  return readTransfer(JSON.stringify(packet));
}

test("题材优先，未指定标签时依次使用分类、人称、受众与连载状态，不使用作品分组", () => {
  const b = initial().books[0];
  b.originalGroup = "项目资料";
  assert.deepEqual(writingTags(b), ["未分类"]);
  b.profile = {
    ...profileDefaults(),
    category: "都市高武",
    perspective: "first",
  };
  assert.deepEqual(writingTags(b), ["系统", "腹黑"]);
  b.profile.tags = ["", "  "];
  assert.deepEqual(writingTags(b), ["都市高武", "第一人称", "男频"]);
  b.profile.audience = "pub";
  assert.equal(writingTags(b).at(-1), "出版/全频");
  b.profile.audienceText = "青少年";
  assert.equal(writingTags(b).at(-1), "青少年");
  assert.deepEqual(writingTags(imported({ status: 1 }).books[0]), ["已完结"]);
  const owner = imported({ tags: [], status: 0, audience: "female" }).books[0];
  assert.deepEqual(writingTags(owner), ["女频", "连载中"]);
  assert.deepEqual(
    writingTags(imported({ tags: ["太空 旅行", "星海"] }).books[0]),
    ["太空 旅行", "星海"],
  );
});

test("旧字符串标签在单书原样保留，已有本地存档只迁移一次，之后编辑或清空均可导出", () => {
  const lib = imported({ tags: original, status: 1 });
  const b = lib.books[0];
  assert.deepEqual(writingTags(b), normalized);
  assert.equal(singleBook(b).book.tags, original);
  // Recreate an NSH save made by the previous array-only reader.
  b.profile.tags = [];
  delete b.legacy.stringTagsRead;
  const upgraded = decode(JSON.stringify(lib));
  const item = upgraded.books[0];
  assert.deepEqual(item.profile.tags, normalized);
  item.profile.intro = "新简介";
  assert.equal(singleBook(item).book.tags, original);
  for (const tags of [["漂流", "石滩"], []]) {
    item.profile.tags = tags;
    const restored = decode(JSON.stringify(upgraded)).books[0];
    assert.deepEqual(restored.profile.tags, tags);
    const packet = singleBook(restored);
    assert.deepEqual(packet.book.tags, tags);
    assert.deepEqual(
      readTransfer(JSON.stringify(packet)).books[0].profile.tags,
      tags,
    );
    assert.deepEqual(writingTags(restored), tags.length ? tags : ["已完结"]);
  }
  assert.equal(JSON.parse(item.legacy.book.payload).tags, original);
});

test("新旧 SQLite 和 ZIP 不重排原标签字符串，编辑后改为旧版支持的数组", async () => {
  const raw = unpack(exportArchive(initial()));
  raw.lib.books[0].tags = original;
  const bytes = pack(raw);
  const plan = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(plan.tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    const prior = (await legacy(query, "tags")).books[0];
    assert.deepEqual(prior.profile.tags, normalized);
    assert.equal(singleBook(prior).book.tags, original);
    const current = await readDatabase(query, plan.assets);
    for (const base of [bytes, current.bytes]) {
      const { data } = importArchive(base, "tags");
      const b = data.books[0];
      assert.deepEqual(b.profile.tags, normalized);
      for (const value of [original, ["星海"], []]) {
        if (Array.isArray(value)) b.profile.tags = value;
        const output = exportArchive(data, base);
        assert.deepEqual(unpack(output).lib.books[0].tags, value);
        const row = prepareDatabase(output).tables.local_books[0];
        assert.deepEqual(JSON.parse(row.payload).tags, value);
      }
    }
  } finally {
    db.close();
  }
});
