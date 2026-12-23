import { referenceRoot } from "./reference-root.mjs";
// Build and independently read a disposable local database with the pinned
// The reference implementation code. Only pure upstream serialization functions run here.
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const ref = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", ref + ":" + file], {
    encoding: "utf8",
  });
const ts = (name) => source("src/storage/" + name + ".ts");
function extract(code, start, end) {
  const i = code.indexOf(start),
    j = code.indexOf(end, i + start.length);
  assert(i >= 0 && j > i);
  return code.slice(i, j);
}
const bridge = ts("desktop-import");
const pure = [
  source("src/utils/word-count.ts"),
  extract(
    ts("local-library-utils"),
    "export const LOCAL_USER_ID",
    "export const sortBySortNo",
  ),
  extract(
    ts("writing-storage"),
    "export const buildChapterStorageKey",
    "export const isTauriRuntime",
  ),
  bridge.slice(bridge.indexOf("export interface SqlStatement")),
  ts("stored-record"),
].join("\n");
const {
  libraryImportStatements,
  writingImportStatements,
  parseStoredChapter,
  parseStoredEntity,
} = Function(
  stripTypeScriptTypes(pure)
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "") +
    ";return {libraryImportStatements,writingImportStatements,parseStoredChapter,parseStoredEntity}",
)();
const rust = source("src-tauri/src/desktop_storage.rs");
const schema = Array.from(
  rust.matchAll(
    /"(CREATE TABLE IF NOT EXISTS (?:desktop_records|desktop_meta|desktop_migration_stage|local_books|local_book_groups|local_volumes|local_chapters|chapter_contents|chapter_versions|sync_settings)\s*\([^"]+\))"/g,
  ),
  (m) => m[1],
);
assert.equal(schema.length, 10);
const [mode, file] = process.argv.slice(2);
assert(file && ["fixture", "verify"].includes(mode));
const root = dirname(file);
const hash = (data) => createHash("sha256").update(data).digest("hex");
const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const asset = {
  __ewAsset: "assets/images/" + hash(image) + ".png",
  sha256: hash(image),
  size: image.length,
  mime: "image/png",
  kind: "data-url",
};
const bookId = "-101",
  volumeId = "-102",
  chapterId = -103;
if (mode === "fixture") {
  assert(!existsSync(file));
  const db = new DatabaseSync(file);
  for (const ddl of schema) db.exec(ddl);
  const add = (namespace, key, value) =>
    db
      .prepare("INSERT INTO desktop_records VALUES (?,?,?)")
      .run(namespace, JSON.stringify(key), JSON.stringify(value));
  const apply = (stmts) =>
    stmts.forEach(({ sql, params }) => db.prepare(sql).run(...params));
  db.exec(
    "INSERT INTO desktop_meta VALUES('storage-schema-version','1'),('browser-migration-v1','complete')",
  );
  mkdirSync(join(root, "assets/images"), { recursive: true });
  writeFileSync(join(root, asset.__ewAsset), image);
  apply(
    libraryImportStatements(
      {
        groups: [
          { id: -111, title: "江南", sortNo: 1 },
          { id: -112, title: "待写", sortNo: 2 },
        ],
        books: [
          {
            id: Number(bookId),
            groupId: "-111",
            title: "渡船",
            coverUrl: asset,
            lastChapterId: chapterId,
          },
        ],
        volumes: [
          {
            id: Number(volumeId),
            bookId,
            title: "汀洲",
            sortNo: 1,
            summary: "入港",
          },
          { id: -105, bookId, title: "空卷", sortNo: 2, summary: "远航" },
        ],
        chapters: [
          {
            id: chapterId,
            bookId,
            volumeId,
            title: "薄雾",
            sortNo: 2,
            wordCount: 2,
          },
          {
            id: -104,
            bookId,
            volumeId,
            title: "归帆",
            sortNo: 1,
            wordCount: 0,
          },
        ],
      },
      false,
    ),
  );
  apply(
    writingImportStatements(
      {
        chapters: [
          {
            userId: "guest",
            bookId,
            chapterId,
            title: "薄雾",
            textContent: "海风",
            localVersion: 7,
            contentJson: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "海风", marks: [{ type: "bold" }] },
                  ],
                },
              ],
            },
          },
        ],
        versions: [
          {
            id: "v1",
            userId: "guest",
            bookId,
            chapterId,
            createdAt: 123,
            textContent: "旧稿",
            contentJson: null,
          },
        ],
        settings: [{ key: "localWritingSettings", value: "{}" }],
      },
      false,
    ),
  );
  add("ew-local-reference/book-reference", bookId, {
    version: 1,
    bookId,
    characters: [{ bookId, id: 7, name: "阿白" }],
  });
  add("ew-local-ai-chat/kv", "sessions:" + bookId, [
    { id: 8, bookId, title: "渡船对话" },
  ]);
  add("ew-local-workflow/kv", "run:1", { id: 1, bookId });
  add("app-settings", "ew-theme", "light");
  add("ew-weixin-log/entries", "fixture", "excluded");
  db.exec(
    "CREATE TABLE fixture_padding(bytes BLOB); INSERT INTO fixture_padding VALUES(zeroblob(9000000));",
  );
  db.close();
  console.log(
    "Built",
    schema.length,
    "tables with upstream import functions",
    ref,
  );
} else {
  const db = new DatabaseSync(file, { readOnly: true });
  assert.equal(
    db.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  const expected = new DatabaseSync(":memory:");
  for (const ddl of schema) expected.exec(ddl);
  for (const ddl of schema) {
    const name = ddl.match(/EXISTS (\w+)/)[1];
    const sql = "PRAGMA table_info(" + name + ")";
    assert.deepEqual(db.prepare(sql).all(), expected.prepare(sql).all());
  }
  const get = (table, id) =>
    parseStoredEntity(
      db.prepare("SELECT payload FROM " + table + " WHERE id=?").get(id)
        .payload,
      table,
    );
  const book = get("local_books", bookId);
  assert.equal(book.title, "渡船");
  assert.equal(book.chapterCount, 2);
  assert.equal(get("local_book_groups", book.groupId).title, "江南");
  assert.equal(get("local_chapters", chapterId).title, "薄雾");
  assert.equal(get("local_volumes", volumeId).title, "汀洲");
  assert.equal(String(book.lastChapterId), String(chapterId));
  assert.equal(get("local_book_groups", -112).title, "待写");
  assert.equal(get("local_volumes", -105).title, "外海");
  assert.equal(get("local_volumes", -105).summary, "新航线");
  assert.equal(get("local_volumes", volumeId).summary, "入港");
  assert.deepEqual(
    db
      .prepare("SELECT id FROM local_chapters ORDER BY sortNo,id")
      .all()
      .map((r) => r.id),
    [-104, -103],
  );
  assert.deepEqual(book.coverUrl, asset);
  assert.deepEqual(readFileSync(join(root, asset.__ewAsset)), image);
  const key = "guest:-101:-103";
  const draft = parseStoredChapter(
    db
      .prepare("SELECT payload FROM chapter_contents WHERE storageKey=?")
      .get(key).payload,
    key,
  );
  assert.equal(draft.textContent, "海风回来了！");
  assert.equal(draft.localVersion, 8);
  assert.equal(draft.contentJson.content[0].content[0].marks[0].type, "bold");
  assert.equal(book.wordCount, 6);
  assert.equal(book.textWordCount, 5);
  const rows = db.prepare("SELECT * FROM desktop_records").all();
  assert.deepEqual(
    rows
      .filter((r) => r.namespace === "app-settings")
      .map((r) => JSON.parse(r.key))
      .sort(),
    [
      "ew-listening-settings",
      "ew-local-ai-models",
      "ew-local-write-stats",
      "ew-skin",
      "ew-theme",
      "ew-ui-preferences",
      "ew-writing-editor",
    ],
  );
  const settings = Object.fromEntries(rows.filter(r => r.namespace === "app-settings")
    .map(r => [JSON.parse(r.key), JSON.parse(r.value)]));
  assert.deepEqual(JSON.parse(settings["ew-local-ai-models"]).models, []);
  assert.equal(JSON.parse(settings["ew-listening-settings"]).engine, "system");
  assert.equal(settings["ew-skin"], "水墨云烟");
  assert.ok(!rows.some((r) => r.namespace.includes("weixin")));
  assert.equal(
    JSON.parse(
      rows.find((r) => r.namespace === "ew-local-reference/book-reference")
        .value,
    ).characters[0].name,
    "阿白",
  );
  assert.equal(
    JSON.parse(rows.find((r) => r.namespace === "ew-local-ai-chat/kv").value)[0]
      .title,
    "渡船对话",
  );
  assert.equal(
    JSON.parse(rows.find((r) => r.namespace === "ew-local-workflow/kv").value)
      .bookId,
    bookId,
  );
  assert.equal(
    JSON.parse(
      db.prepare("SELECT payload FROM chapter_versions WHERE id='v1'").get()
        .payload,
    ).textContent,
    "旧稿",
  );
  console.log(
    "PASS upstream readers, 10 schemas, 2 chapters, 1 cover, 1 reference, chat, workflow, settings and history",
    ref,
  );
  db.close();
  expected.close();
}
