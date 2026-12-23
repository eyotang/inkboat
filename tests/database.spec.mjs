import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, write } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import {
  readDatabase,
  prepareDatabase,
  databaseStatements,
  verifyDatabase,
} from "../src/exchange/database.ts";
import { stores } from "../src/exchange/desktopRecords.ts";

const decode = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const encode = (data) => new TextEncoder().encode(JSON.stringify(data));
function fixture() {
  const data = initial(),
    book = data.books[0];
  book.name = "十月 '雨'\n.shell unexpected";
  book.groupOverride = "秋";
  book.coverOverride = "data:image/png;base64,AAEC";
  book.volumeNames = ["第一卷", "空卷"];
  const ch = book.chapters[0];
  ch.body = "甲 乙🌊，\n丙！";
  ch.history.push("过去");
  const archive = unpack(exportArchive(data));
  const bookId = String(archive.lib.books[0].id);
  archive.w.settings = [
    { key: "bookWordCounts:guest", value: JSON.stringify({ [bookId]: 999 }) },
    { key: "localWritingSettings", value: '{"mode":"paper"}' },
  ];
  delete archive.files["fonts.json"];
  archive.fonts.push({ id: "f1", name: "宋" });
  archive.files["fonts/f1"] = Uint8Array.of(79, 84, 84, 79, 255);
  delete archive.files["local-storage.json"];
  archive.settings = { "ew-theme": "classic" };
  for (const [name, namespace] of Object.entries(stores)) {
    const [db, store] = namespace.split("/");
    const value = { bookId, descriptor: name };
    if (name === "reference")
      Object.assign(value, {
        version: 1,
        characters: [{ id: 6, bookId, name: "阿白" }],
      });
    if (name === "ai-images") {
      value.image = {
        __ewBlob: true,
        entry: "idb-blobs/ai-images/0",
        type: "image/jpeg",
      };
      archive.files[value.image.entry] = Uint8Array.of(255, 216, 255, 217);
    }
    const key =
      name === "reference" ? bookId : name === "workflow" ? "run:1" : 4;
    archive.files["idb/" + name + ".json"] = encode({
      db,
      store,
      records: [{ key, value }],
    });
  }
  return pack(archive);
}
function open(bytes = fixture()) {
  const plan = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  const script = [...databaseStatements(plan.tables)].join("");
  assert(!script.includes(".shell"));
  db.exec(script);
  const query = async (sql) => db.prepare(sql).all();
  return { ...plan, db, query };
}
test("2.1.3 独立库往返后 13 类资料、字体、封面、附件、历史和标点统计均可读", async () => {
  const { db, query, assets, tables } = open();
  await verifyDatabase(query, tables);
  assert.equal(tables.chapter_contents[0].wordCount, 7);
  assert.equal(tables.chapter_contents[0].textWordCount, 3);
  db.exec(
    `INSERT INTO desktop_records VALUES('ew-weixin-log/entries','"private"','"outside"'),('app-settings','"ew-workflow-active-run"','"obsolete"')`,
  );
  const read = await readDatabase(query, assets);
  assert.equal(read.skipped, 2);
  assert.equal(read.records, 16);
  const archive = unpack(read.bytes);
  assert.deepEqual(archive.settings, { "ew-theme": "classic" });
  assert.equal(archive.w.settings[1].key, "localWritingSettings");
  assert.deepEqual(
    archive.files["fonts/f1"],
    Uint8Array.of(79, 84, 84, 79, 255),
  );
  for (const name in stores) {
    const t = decode(archive.files["idb/" + name + ".json"]);
    assert.equal(t.records[0].value.descriptor, name);
    if (name === "ai-images")
      assert.deepEqual(
        archive.files[t.records[0].value.image.entry],
        Uint8Array.of(255, 216, 255, 217),
      );
  }
  const { data } = importArchive(read.bytes, "db");
  const b = data.books[0];
  assert.equal(b.name, "十月 '雨'\n.shell unexpected");
  assert.equal(b.originalCover, "data:image/png;base64,AAEC");
  assert.equal(b.originalGroup, "秋");
  assert.equal(b.cards[0].title, "阿白");
  assert.deepEqual(b.volumeNames, ["第一卷", "空卷"]);
  assert.equal(b.chapters[0].history[0], "过去");
  write(b.chapters[0], "第二次编辑");
  const next = open(exportArchive(data, read.bytes));
  await verifyDatabase(next.query, next.tables);
  assert.equal(next.tables.chapter_contents[0].wordCount, 5);
  assert.equal(JSON.parse(next.tables.sync_settings[0].value)["1"], 5);
  assert.equal(
    (await query("select wordCount from chapter_contents"))[0].wordCount,
    7,
  );
  db.close();
  next.db.close();
});
test("原版未写入正文的零字章按绑定作者生成空稿，已有字数缺稿则拒绝", async () => {
  const { db, query, assets } = open();
  db.exec(
    "DELETE FROM chapter_contents;UPDATE local_books SET payload=json_set(payload,'$.ownerUserId','writer')",
  );
  await assert.rejects(readDatabase(query, assets), /缺少正文/);
  db.exec(
    "UPDATE local_chapters SET payload=json_set(payload,'$.wordCount',0,'$.textWordCount',0)",
  );
  const { bytes, blank } = await readDatabase(query, assets);
  assert.equal(blank, 1);
  assert.equal(unpack(bytes).w.chapters[0].userId, "writer");
  assert.equal(importArchive(bytes, "db").data.books[0].chapters[0].body, "");
  db.close();
});
test("拒绝不完整迁移、未来版本、归属冲突和损坏附件，检测写后篡改", async () => {
  const { db, query, assets, tables } = open();
  await assert.rejects(readDatabase(query), /附件缺失/);
  const tampered = Object.fromEntries(
    Object.keys(assets).map((k) => [k, new Uint8Array(2)]),
  );
  await assert.rejects(readDatabase(query, tampered), /校验失败/);
  for (const [sql, error] of [
    [
      "UPDATE desktop_meta SET value='2' WHERE key='storage-schema-version'",
      /升级/,
    ],
    ["INSERT INTO desktop_migration_stage VALUES('x','x','x')", /迁移/],
    ["UPDATE chapter_contents SET conflict=1", /冲突/],
    [
      `UPDATE chapter_contents SET payload=json_set(payload,'$.chapterId',-500)`,
      /编号/,
    ],
    [
      `UPDATE local_books SET payload=json_set(payload,'$.coverUrl.__ewAsset','../invalid')`,
      /路径异常/,
    ],
    ["DROP TABLE desktop_meta", /结构不完整/],
  ]) {
    db.exec("BEGIN;" + sql);
    await assert.rejects(readDatabase(query, assets), error);
    db.exec("ROLLBACK");
  }
  db.exec("UPDATE chapter_contents SET wordCount=0");
  await assert.rejects(verifyDatabase(query, tables), /回读不一致/);
  db.close();
});
test("不接受伪造的库名或跨表附件引用", () => {
  const archive = unpack(fixture());
  const f = "idb/ai-images.json",
    row = decode(archive.files[f]);
  row.db = "ew-weixin-log";
  archive.files[f] = encode(row);
  assert.throws(() => prepareDatabase(pack(archive)), /资料表/);
  row.db = "ew-local-ai-images";
  row.records[0].value.image.entry = "idb-blobs/rank/0";
  archive.files["idb-blobs/rank/0"] = Uint8Array.of(20);
  archive.files[f] = encode(row);
  assert.throws(() => prepareDatabase(pack(archive)), /附件归属/);
});

test("数据行分页重试后不重读、不跳过，超过一页的记录仍属同一批", async () => {
  const { db, query, assets } = open();
  for (let i = 1; i <= 71; i++)
    db.prepare("INSERT INTO sync_settings VALUES (?,?)").run(
      "item-" + i,
      "序号" + i,
    );
  let attempts = 0;
  const { bytes } = await readDatabase(async (sql) => {
    if (sql.includes("FROM sync_settings") && sql.includes("LIMIT 64")) {
      attempts++;
      throw Object.assign(Error("limit"), {
        code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
      });
    }
    return query(sql);
  }, assets);
  assert.equal(attempts, 1);
  const entries = unpack(bytes).w.settings;
  assert.equal(entries.length, 73);
  assert.equal(entries.at(-1).value, "序号71");
  db.close();
});

test("旧版 SQLite 书架往返保留空组，忽略已删除的组", async () => {
  const data = initial();
  data.groupNames = ["参考", "待写", "撤销"];
  data.books[0].groupOverride = "参考";
  const pkg = unpack(exportArchive(data));
  pkg.lib.groups[2].deletedAt = "2026-01-01T00:00:00Z";
  const { db, query, assets } = open(pack(pkg));
  try {
    const { bytes } = await readDatabase(query, assets);
    const { legacy } = await import("../src/exchange/legacy.ts");
    const old = await legacy(query, "test");
    for (const value of [old, importArchive(bytes, "db").data]) {
      assert.deepEqual(value.groupNames, ["参考", "待写"]);
      assert.equal(value.books[0].originalGroup, "参考");
    }
    assert.deepEqual(
      importArchive(exportArchive(old), "again").data.groupNames,
      ["参考", "待写"],
    );
  } finally {
    db.close();
  }
});

test("全量备份显式写入默认偏好和目标，SQLite 保持本机目录隔离并可覆盖旧设置", async () => {
  const original = initial();
  original.preferences.archiveDir = "私人目录";
  const bytes = exportArchive(original, undefined, true, true);
  const { db, assets, query } = open(bytes);
  try {
    const saved = await readDatabase(query, assets);
    const pkg = unpack(saved.bytes);
    assert.equal(JSON.stringify(pkg.settings).includes("私人目录"), false);
    assert.equal(JSON.stringify(pkg.w.settings).includes("私人目录"), false);
    const loaded = importArchive(saved.bytes, "settings");
    assert.equal(loaded.editor.tone, 1);
    assert.equal(loaded.editor.typingEffect, "ripple");
    assert.equal(loaded.editor.focusMode, false);
    assert.equal(loaded.editor.rightPanel, "");
    assert.equal(loaded.editor.typewriter, 0);
    assert.equal(loaded.editor.autoBackup, true);
    assert.equal(loaded.editor.copies, 20);
    assert.equal(loaded.editor.minutes, 10);
    assert.equal(loaded.wordCountMode, "all");
    assert.equal(loaded.targets.modelDaily, 4000);
    assert.equal(loaded.targets.otherDaily, 4000);
  } finally {
    db.close();
  }
});
