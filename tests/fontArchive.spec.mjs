import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import {
  fontFamily,
  selection,
  mergeFonts,
  validFont,
} from "../src/exchange/fontArchive.ts";
import {
  exportArchive,
  importArchive,
  digest,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const body = new Uint8Array(readFileSync("assets/desk/MaShanZheng.ttf")),
  id = digest(body);
const key = "ew-imported-font-" + id;
const row = { id, label: "山间手记", createdAt: 600 };
const faces = { selected: id, rows: [row], bytes: { [id]: body }, skipped: 0 };
const backup = () =>
  exportArchive(initial(), undefined, true, true, undefined, faces);
test("正文预设和原版导入字体的 CSS 名称互认", () => {
  for (const choice of [
    "",
    "@song",
    "@fang",
    "@kai",
    "@wenkai",
    "@hei",
    "@arial",
    "@times",
    id,
  ])
    assert.equal(selection(fontFamily(choice)), choice);
  assert.equal(
    selection('"Noto Serif SC", "Songti SC", SimSun, serif'),
    "@song",
  );
  assert.equal(selection("url(fake)"), undefined);
  assert.equal(selection('"ew-imported-font-../secret"'), undefined);
  assert.equal(validFont(body), true);
  assert.equal(validFont(body.subarray(0, 11)), false);
  assert.equal(
    validFont(Uint8Array.of(79, 84, 84, 79, 0, 0, 0, 0, 0, 0, 0, 0)),
    true,
  );
});
test("实际 TTF 经整库 ZIP 和 SQLite 回读保留字体数据、命名、导入时间和正文设置", async () => {
  const bytes = backup(),
    a = unpack(bytes);
  assert.deepEqual(a.fonts, [{ id: key, name: row.label, createdAt: 600 }]);
  assert.equal(a.meta.counts.fonts, 1);
  assert.equal(a.meta.checksums["fonts/" + key], id);
  assert.equal(
    JSON.parse(a.settings["ew-writing-editor"]).fontFamily,
    '"' + key + '", system-ui, sans-serif',
  );
  const { tables, assets } = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  db.exec([...databaseStatements(tables)].join(""));
  const result = await readDatabase(
    async (sql) => db.prepare(sql).all(),
    assets,
  );
  db.close();
  for (const file of [bytes, result.bytes]) {
    const restored = importArchive(file, "batch").fontTransfer;
    assert.equal(restored.selected, id);
    assert.deepEqual(restored.rows, [row]);
    assert.equal(digest(restored.bytes[id]), id);
  }
});
test("合并保留本机同号名称，覆盖采用备份列表，空覆盖清除选择", () => {
  const current = {
    rows: [
      { ...row, label: "本机" },
      { id: "a".repeat(64), label: "保留" },
    ],
    selected: "@wenkai",
  };
  const merged = mergeFonts(current, faces, false);
  assert.equal(merged.rows.length, 2);
  assert.equal(merged.rows[0].label, "本机");
  assert.equal(merged.selected, id);
  assert.deepEqual(mergeFonts(current, faces, true), {
    rows: [row],
    selected: id,
  });
  assert.deepEqual(
    mergeFonts(current, { rows: [], bytes: {}, skipped: 0 }, true),
    { rows: [], selected: "" },
  );
});
test("重封装校验清单也不能冒用原字体编号，旧格式留在原包", () => {
  const a = unpack(backup());
  a.files["fonts/" + key][100] ^= 1;
  assert.throws(() => importArchive(pack(a), "batch"), /字体/);
  delete a.files["fonts.json"];
  a.fonts[0].id = "legacy";
  a.files["fonts/legacy"] = a.files["fonts/" + key];
  delete a.files["fonts/" + key];
  const b = importArchive(pack(a), "batch").fontTransfer;
  assert.equal(b.rows.length, 0);
  assert.equal(b.skipped, 1);
});
test("两批同一字体不同名称用当前名称统一，删除重复文件且保留其余偏好", () => {
  const first = backup();
  const original = unpack(first);
  original.fonts[0].name = "源名";
  delete original.files["fonts.json"];
  const source = pack(original);
  const data = importArchive(source, "old").data;
  const second = exportArchive(
    data,
    source,
    false,
    true,
    undefined,
    faces,
    false,
  );
  const out = unpack(combineArchives([first, second]));
  assert.equal(out.fonts.length, 1);
  assert.equal(out.fonts[0].name, row.label);
  assert.equal(digest(out.files["fonts/" + key]), id);
});

test("预览展示版本、提示词、历史、资料和字体数量，兼容无资料字段的老包", async () => {
  const { inspectArchive } = await import(
    "../src/exchange/archiveInspection.ts"
  );
  const meta = {
    appVersion: "2.1.3",
    platform: "macos",
    createdAt: "bad",
    counts: {
      books: 2,
      chapters: 10,
      versions: 4,
      fonts: 3,
      localStorageKeys: 8,
      idb: { workflow: 2, reference: 1 },
    },
  };
  const details = Object.fromEntries(
    inspectArchive(meta, { "prompts/a": 1, "prompts/b/c": 2, "fonts/a": 3 }),
  );
  assert.equal(details.备份时间, "未知");
  assert.equal(details.来源版本, "2.1.3 · macos");
  assert.equal(details.作品, "2 本 · 10 章 · 版本历史 4 条");
  assert.equal(details.资料, "参考资料 1 本 · 工作流 2 条");
  assert.equal(details.其它, "字体 3 个 · 提示词与技能文件 2 个 · 配置项 8 项");
  delete meta.counts.idb;
  assert.match(Object.fromEntries(inspectArchive(meta, {})).资料, /旧版本/);
});

test("结果统计只计算已关联到恢复作品的历史，区分原包资料与提示词", async () => {
  const { restoredItems } = await import(
    "../src/exchange/archiveInspection.ts"
  );
  const books = [
    { chapters: [{ history: ["旧章", "新章"] }, { history: [] }] },
    { chapters: [] },
  ];
  const files = {
    "prompts/test.md": 1,
    "prompts/skills/first.md": 2,
    "fonts/name": 3,
  };
  const meta = {
    counts: {
      versions: 20,
      chapters: 5,
      books: 4,
      idb: { reference: 2, workflow: 3 },
    },
  };
  assert.deepEqual(restoredItems(books, files, meta), {
    books: 2,
    chapters: 2,
    versions: 2,
    prompts: 2,
    records: "参考资料 2 本 · 工作流 3 条",
  });
});
