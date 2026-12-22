import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import {
  readRecordTable,
  readRecordArchive,
  writeRecordArchive,
  recordFile,
} from "../src/exchange/recordArchive.ts";
import {
  numberInvocations,
  filterRecords,
  sceneOptions,
  mergeInvocations,
  readInvocations,
  invocationTime,
  summarizeInvocations,
} from "../src/core/records.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
const sample = {
  id: -81,
  scene: "outline",
  sceneLabel: "提纲",
  modelCode: "-11",
  modelName: "青山",
  recordType: "text",
  input: "初稿\nAPI-key: secret-value",
  output: "终稿\nhttps://example.invalid/?key=secret-value",
  errorMsg: "secret-value",
  status: 1,
  duration: 2234,
  inputTokens: 1,
  outputTokens: 4,
  usageSource: "reported",
  createTime: "2026-12-31T23:59:59.123Z",
};
const table = (...entries) => ({
  db: "ew-local-ai-records",
  store: "records",
  keyPath: "id",
  records: entries.map((value) => ({ key: value.id, value })),
});
function batch(name, entries) {
  const d = initial();
  d.books[0].name = name;
  const p = unpack(exportArchive(d));
  p.files[recordFile] = new TextEncoder().encode(
    JSON.stringify(table(...entries)),
  );
  return pack(p);
}
test("原版调用按编号补齐，ZIP 和 SQLite 再导入不重复、无原始错误和授权字段", async () => {
  const a = batch("潮声", [sample]);
  const b = batch("渡口", [
    { ...sample, modelName: "冲突" },
    {
      ...sample,
      id: -82,
      recordType: "image",
      scene: "image",
      sceneLabel: "画师",
      status: 0,
      usageSource: "unavailable",
      inputTokens: 0,
      outputTokens: 0,
    },
  ]);
  const combined = combineArchives([a, b]);
  const restored = importArchive(combined, "合批");
  const rows = restored.calls.rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].model, "青山");
  assert.deepEqual(summarizeInvocations(rows), {
    total: 2,
    success: 1,
    failed: 1,
    unknown: 1,
    input: 1,
    output: 4,
  });
  assert.equal(mergeInvocations(rows, rows).accepted, 0);
  const bytes = exportArchive(
    restored.data,
    combined,
    true,
    true,
    undefined,
    undefined,
    true,
    undefined,
    null,
    undefined,
    undefined,
    rows,
  );
  const raw = new TextDecoder().decode(unpack(bytes).files[recordFile]);
  assert(!raw.includes("secret-value"));
  assert(!raw.includes("errorMsg"));
  assert(!raw.includes("example.invalid"));
  const { tables, assets } = prepareDatabase(bytes),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    assert.deepEqual(importArchive(copy.bytes, "桌面").calls.rows, rows);
  } finally {
    db.close();
  }
});
test("同名场景按代码区分，原版时间按 ISO 日期边界筛选", () => {
  const { rows } = readRecordTable(
    table(sample, {
      ...sample,
      id: -82,
      scene: "outline_append",
      createTime: "2027-01-01T00:00:00.000Z",
      status: 3,
    }),
  );
  assert.equal(sceneOptions(rows).length, 2);
  assert.deepEqual(
    filterRecords(rows, { sceneCode: "outline", keyword: "-11" }),
    [rows[1]],
  );
  assert.equal(invocationTime(rows[1]), "2026-12-31 23:59:59");
  assert.deepEqual(
    filterRecords(rows, { start: "2027-01-01", keyword: "终稿" }),
    [rows[0]],
  );
  assert.deepEqual(filterRecords(rows, { end: "2026-12-31" }), [rows[1]]);
});
test("微信不留文本，测试不存回显，输入输出截断且不遗留半个代理对", () => {
  const { rows } = readRecordTable(
    table(
      { ...sample, scene: "weixin" },
      { ...sample, id: 2, scene: "model_test", output: "secret-value" },
      { ...sample, id: 3, output: "潮".repeat(1999) + "🌙" },
    ),
  );
  assert(!rows[0].ledger.text);
  assert.equal(rows[1].ledger.text.output, "");
  assert.equal(rows[2].ledger.text.output.length, 1999);
  const files = {};
  writeRecordArchive(files, rows);
  assert.deepEqual(readRecordArchive(files).rows, rows);
  assert(!JSON.stringify(rows).includes("secret-value"));
});
test("未提供表与显式空表不同，无效结构、键值、状态或统计字段拒绝恢复", () => {
  assert.equal(readRecordArchive({}), undefined);
  assert.deepEqual(readRecordTable(table()).rows, []);
  assert.throws(() => readRecordTable({ ...table(sample), store: "other" }));
  assert.throws(() => readRecordTable(table(sample, sample)));
  assert.throws(() =>
    readRecordTable({
      ...table(sample),
      records: [{ key: 55, value: sample }],
    }),
  );
  for (const patch of [
    { status: 2 },
    { duration: -1 },
    { id: 0 },
    { recordType: "other" },
    { createTime: "bad" },
    { usageSource: "bogus" },
    { inputTokens: null },
  ])
    assert.throws(
      () => readRecordTable(table({ ...sample, ...patch })),
      /AI 调用记录/,
    );
});
test("上限保留最近千条，旧概要同毫秒编号稳定，不导出生成中记录", () => {
  const { rows, trimmed } = readRecordTable(
    table(
      ...Array.from({ length: 1003 }, (_, i) => ({
        ...sample,
        id: i + 1,
        createTime: new Date(i + 1000).toISOString(),
      })),
    ),
  );
  assert.equal(trimmed, 3);
  assert.equal(rows[0].ledger.id, 1003);
  assert.equal(rows.at(-1).ledger.id, 4);
  const { ledger, ...legacy } = rows[0];
  const fixed = numberInvocations([legacy, legacy]);
  assert.notEqual(fixed[0].ledger.id, fixed[1].ledger.id);
  assert.deepEqual(readInvocations(JSON.stringify(fixed)), fixed);
  assert.throws(() => readInvocations(JSON.stringify([fixed[0], fixed[0]])));
  const files = {};
  writeRecordArchive(files, [...fixed, { ...legacy, status: "生成中" }]);
  assert.equal(readRecordArchive(files).rows.length, 2);
});
test("旧表的无类型条目仅保留在来源包，不当成清空指令，带类型的错误仍会拒绝", () => {
  const raw = { id: 8, descriptor: "archive-only" };
  const parsed = importArchive(batch("合成", [raw, sample]), "legacy");
  assert.equal(parsed.calls.skipped, 1);
  assert.equal(parsed.calls.rows.length, 1);
  assert(!JSON.stringify(parsed.calls).includes("archive-only"));
  assert.throws(
    () => importArchive(batch("错误", [raw, { ...sample, status: 7 }]), "bad"),
    /AI 调用记录/,
  );
});
