import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { migrate, publish } from "./migrate.mjs";
import { decode, write, move, chapter, initial } from "./library.ts";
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
  publish(data, out);
  assert.throws(() => publish(initial(), out), /EEXIST/);
  assert.deepEqual(decode(readFileSync(out, "utf8")), data);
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
  write(c, "新版本");
  assert.equal(c.history[0], "上版");
  assert.equal(Object.values(c.days)[0], 1);
  b.chapters.push(chapter(2));
  move(b, 1);
  assert.equal(b.index, 1);
  c.volume = "第二卷";
  move(b, -1, true);
  assert.equal(b.index, 0);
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
 import {publish} from './migrate.mjs'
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
  const { legacy } = await import("./legacy.ts");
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
});
