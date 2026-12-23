import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { migrate, publish } from "../scripts/migrate.mjs";
import {
  decode,
  write,
  move,
  chapter,
  initial,
  snapshot,
  captureVersion,
  restore,
} from "../src/core/library.ts";
import { performance } from "node:perf_hooks";
test("SQLite 只读迁移、往返、拒绝冲突和覆盖", () => {
  mkdirSync(".tools", { recursive: true });
  const dir = mkdtempSync(".tools/sql-"),
    src = dir + "/test.db",
    out = dir + "/copy.json";
  const db = new DatabaseSync(src);
  db.exec(`CREATE TABLE local_books(id INTEGER PRIMARY KEY,title TEXT,payload TEXT,deletedAt TEXT);
 CREATE TABLE local_volumes(id INTEGER PRIMARY KEY,bookId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
 CREATE TABLE local_chapters(id INTEGER PRIMARY KEY,bookId TEXT,volumeId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
 CREATE TABLE chapter_contents(bookId TEXT,chapterId INTEGER,payload TEXT);
 CREATE TABLE chapter_versions(chapterId INTEGER,createdAt INTEGER,payload TEXT);
 INSERT INTO local_books VALUES(1,'合成','{}',NULL),(2,'废稿','{}','deleted');
 INSERT INTO local_volumes VALUES(3,'1','{"title":"卷甲"}',1,NULL);
 INSERT INTO local_chapters VALUES(4,'1','3','{"title":"章甲"}',1,NULL);
 INSERT INTO chapter_contents VALUES('1',4,'{"textContent":"合成稿","contentJson":{"type":"doc"}}');
 INSERT INTO chapter_versions VALUES(4,1,'{"textContent":"初稿"}');`);
  const before = readFileSync(src);
  const data = migrate(src);
  assert.deepEqual(before, readFileSync(src));
  assert.equal(data.books.length, 1);
  const c = data.books[0].chapters[0];
  assert.equal(c.rich.type, "doc");
  assert.equal(c.body, "合成稿");
  assert.deepEqual(c.history, ["初稿"]);
  assert.deepEqual(c.versionMeta, [{ createdAt: 1 }]);
  publish(data, out);
  assert.throws(() => publish(initial(), out), /EEXIST/);
  assert.deepEqual(decode(readFileSync(out, "utf8")), data);
  const at = Date.UTC(2026, 11, 21);
  const doc = (text) => ({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text, marks: [{ type: "bold" }] }],
      },
    ],
  });
  db.prepare("UPDATE chapter_contents SET payload=?").run(
    JSON.stringify({
      textContent: "合成稿",
      contentJson: doc("合成稿"),
      remoteVersion: 5,
      userId: "guest",
    }),
  );
  const add = db.prepare("INSERT INTO chapter_versions VALUES(4,?,?)");
  const version = {
    bookId: "1",
    chapterId: 4,
    userId: "guest",
    title: "旧章名",
    textContent: "图文稿",
    contentJson: doc("图文稿"),
    remoteVersion: 4,
    source: "local",
    remark: "全书替换前",
  };
  add.run(at, JSON.stringify(version));
  add.run(at + 1, JSON.stringify({ ...version, bookId: "2" }));
  add.run(at + 2, JSON.stringify({ ...version, userId: "other" }));
  const original = readFileSync(src);
  publish(migrate(src), dir + "/rich.json");
  assert.deepEqual(readFileSync(src), original);
  const copy = decode(readFileSync(dir + "/rich.json", "utf8")).books[0]
    .chapters[0];
  assert.equal(copy.versionBase, 5);
  assert.deepEqual(copy.history, ["图文稿", "初稿"]);
  assert.deepEqual(copy.versionMeta, [
    {
      createdAt: at,
      title: "旧章名",
      remoteVersion: 4,
      source: "local",
      remark: "全书替换前",
    },
    { createdAt: 1 },
  ]);
  assert.deepEqual(copy.formats, [
    { body: "图文稿", doc: doc("图文稿") },
    null,
  ]);
  assert.equal(restore(copy, 0, at + 1000), true);
  assert.equal(copy.title, "旧章名");
  assert.equal(copy.body, "图文稿");
  assert.deepEqual(copy.rich, doc("图文稿"));
  assert.equal(restore(copy, 0, at + 2000), true);
  assert.equal(copy.title, "章甲");
  assert.equal(copy.body, "合成稿");
  assert.deepEqual(copy.rich, doc("合成稿"));
  db.exec(`UPDATE chapter_contents SET payload='{"conflict":true}'`);
  assert.throws(() => migrate(src), /冲突/);
  db.exec("DELETE FROM chapter_contents");
  assert.throws(() => migrate(src), /缺失/);
  assert.throws(() => publish({}, dir + "/bad"));
  assert.equal(existsSync(dir + "/bad"), false);
  db.close();
});
test("旧格式升级、历史和排序", () => {
  const b = decode(
    '{"index":0,"books":[{"name":"旧","notes":"","chapters":[{"title":"旧","body":"上版","history":[]}],"index":0}]}',
  ).books[0];
  const c = b.chapters[0];
  const at = Date.UTC(2026, 11, 21);
  assert.equal(captureVersion(c, at), false);
  assert.deepEqual(c.history, []);
  assert.equal(snapshot(c, "手动快照", at), true);
  write(c, "新版本");
  assert.equal(captureVersion(c, at + 160), false);
  assert.deepEqual(c.history, ["上版"]);
  assert.equal(Object.values(c.days)[0], 1);
  b.chapters.push(chapter(2));
  move(b, 1);
  assert.equal(b.index, 1);
  c.volume = "第二卷";
  move(b, -1, true);
  assert.equal(b.index, 0);
  assert.equal(b.chapters[b.index], c);
  assert.equal(restore(c, 0, at + 1000), true);
  assert.equal(c.body, "上版");
  assert.deepEqual(c.history, ["新版本", "上版"]);
  assert.equal(c.versionMeta[1].createdAt, at);
});
test("百万字 JSON 大稿", () => {
  const data = initial(),
    b = data.books[0];
  b.chapters = Array.from({ length: 100 }, (_, i) => ({
    ...chapter(i + 1),
    body: "稿".repeat(10000),
  }));
  const t = performance.now();
  write(b.chapters[0], b.chapters[0].body + "尾");
  const raw = JSON.stringify(data),
    saved = performance.now();
  assert.equal(decode(raw).books[0].chapters[0].body.length, 10001);
  console.log(
    "百万字编辑序列化 ms",
    saved - t,
    "回读 ms",
    performance.now() - saved,
  );
});
test("写入中断不会发布残缺备份", async () => {
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(".tools/crash-"),
    out = dir + "/new.json";
  const before = dir + "/last.json";
  publish(initial(), before);
  const result = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {publish} from './scripts/migrate.mjs'
 publish({toJSON(){process.kill(process.pid,'SIGKILL')}},process.argv[1])
 `,
    out,
  ]);
  assert.equal(result.signal, "SIGKILL");
  assert.equal(existsSync(out), false);
  assert.deepEqual(decode(readFileSync(before, "utf8")), initial());
});

test("应用内 SQLite 查询保留空卷、元数据和历史", async () => {
  const { execFileSync } = await import("node:child_process");
  const { legacy } = await import("../src/exchange/legacy.ts");
  const src = mkdtempSync(".tools/app-sql-") + "/test.db";
  const db = new DatabaseSync(src);
  db.exec(`CREATE TABLE local_books(id INTEGER PRIMARY KEY,title TEXT,payload TEXT,deletedAt TEXT);
 CREATE TABLE local_volumes(id INTEGER PRIMARY KEY,bookId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
 CREATE TABLE local_chapters(id INTEGER PRIMARY KEY,bookId TEXT,volumeId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
 CREATE TABLE chapter_contents(bookId TEXT,chapterId INTEGER,payload TEXT);
 CREATE TABLE chapter_versions(chapterId INTEGER,createdAt INTEGER,payload TEXT);
 INSERT INTO local_books VALUES(1,'合成','{"extra":42}',NULL);
 INSERT INTO local_volumes VALUES(3,'1','{"title":"卷甲"}',1,NULL),(5,'1','{"title":"空卷"}',2,NULL);
 INSERT INTO local_chapters VALUES(4,'1','3','{"title":"章甲"}',1,NULL);
 INSERT INTO chapter_contents VALUES('1',4,'{"textContent":"合成稿"}');
 INSERT INTO chapter_versions VALUES(4,1,'{"textContent":"初稿"}');`);
  db.close();
  const before = readFileSync(src);
  const data = await legacy(
    async (sql) =>
      JSON.parse(
        execFileSync(
          "/usr/bin/sqlite3",
          [
            "-init",
            "/dev/null",
            "-safe",
            "-readonly",
            "-json",
            src,
            "PRAGMA trusted_schema=OFF;" + sql,
          ],
          { encoding: "utf8" },
        ).trim() || "[]",
      ),
    "copy.sqlite",
  );
  assert.deepEqual(before, readFileSync(src));
  const b = decode(JSON.stringify(data)).books[0];
  assert.equal(b.legacy.volumes.length, 2);
  assert.equal(JSON.parse(b.legacy.book.payload).extra, 42);
  assert.deepEqual(b.chapters[0].history, ["初稿"]);
  assert.deepEqual(b.chapters[0].versionMeta, [{ createdAt: 1 }]);
});

test("旧库桌面和命令行保留空分组、空卷、零字章、封面和上次章节，拒绝归属冲突", async () => {
  const { legacy, compatible } = await import("../src/exchange/legacy.ts");
  const { exportArchive, unpack } = await import("../src/exchange/archive.ts");
  const src = mkdtempSync(".tools/app-sql-") + "/legacy.db";
  const db = new DatabaseSync(src);
  const read = () => legacy(async (sql) => db.prepare(sql).all(), "sqlite");
  try {
    db.exec(`
CREATE TABLE local_books(id INTEGER PRIMARY KEY,title TEXT,groupId TEXT,lastChapterId INTEGER,payload TEXT,deletedAt TEXT);
CREATE TABLE local_book_groups(id INTEGER PRIMARY KEY,sortNo INTEGER,payload TEXT,deletedAt TEXT);
CREATE TABLE local_volumes(id INTEGER PRIMARY KEY,bookId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
CREATE TABLE local_chapters(id INTEGER PRIMARY KEY,bookId TEXT,volumeId TEXT,payload TEXT,sortNo INTEGER,deletedAt TEXT);
CREATE TABLE chapter_contents(bookId TEXT,chapterId INTEGER,userId TEXT,payload TEXT);
CREATE TABLE chapter_versions(chapterId INTEGER,createdAt INTEGER,payload TEXT);
INSERT INTO local_books VALUES(11,'渡船','13',19,'{"ownerUserId":"author","coverUrl":"data:image/png;base64,AAEC"}',NULL);
INSERT INTO local_book_groups VALUES(12,1,'{"title":"待写"}',NULL),(13,2,'{"title":"江南"}',NULL),(14,3,'{"title":"删除"}','deleted');
INSERT INTO local_volumes VALUES(16,'11','{"title":"春潮"}',10,NULL),(15,'11','{"title":"外海","summary":"远航"}',20,NULL);
INSERT INTO local_chapters VALUES(19,'11','16','{"title":"薄雾","wordCount":2}',2,NULL),(20,'11','16','{"title":"归帆","wordCount":0}',1,NULL);
INSERT INTO chapter_contents VALUES('11',19,'author','{"textContent":"海风"}');
INSERT INTO chapter_versions VALUES(19,3,'{"textContent":"旧稿"}');`);
    const before = readFileSync(src);
    const data = await read();
    assert.deepEqual(migrate(src), data);
    assert.deepEqual(readFileSync(src), before);
    const b = data.books[0];
    assert.deepEqual(data.groupNames, ["待写", "江南"]);
    assert.equal(b.originalGroup, "江南");
    assert.equal(b.originalCover, "data:image/png;base64,AAEC");
    assert.equal(b.index, 1);
    assert.equal(b.chapters[0].legacy.draft.userId, "author");
    assert.deepEqual(
      b.chapters.map((c) => c.body),
      ["", "海风"],
    );
    assert.deepEqual(b.chapters[1].history, ["旧稿"]);
    const out = compatible(b);
    assert.deepEqual(
      out.volumes.map((v) => [v.id, v.sortNo, v.summary]),
      [
        [16, 10, undefined],
        [15, 20, "远航"],
      ],
    );
    assert.equal(out.book.lastChapterId, 19);
    const { lib } = unpack(exportArchive(data));
    assert.deepEqual(
      lib.groups.map((g) => g.id),
      [12, 13],
    );
    assert.equal(lib.volumes.find((v) => v.id === 15).summary, "远航");
    for (const change of [
      { userId: "other" },
      { bookId: 99 },
      { chapterId: 20 },
    ]) {
      db.prepare("UPDATE chapter_contents SET payload=?").run(
        JSON.stringify({ ...change, textContent: "误配" }),
      );
      await assert.rejects(read, /不符/);
      assert.throws(() => migrate(src), /不符/);
    }
    db.exec("DELETE FROM chapter_contents");
    await assert.rejects(read, /缺少正文/);
  } finally {
    db.close();
  }
});
