import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  })
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "");
import {
  readRecordTable,
  writeRecordArchive,
  recordFile,
} from "../src/exchange/recordArchive.ts";
import {
  filterRecords,
  recordPage,
  summarizeInvocations,
  sceneOptions,
  mergeInvocations,
  invocationTime,
} from "../src/core/records.ts";
const original = src("storage/local-ai-records.ts");
const backup = src("storage/full-backup-idb.ts");
const table = {
  db: "ew-local-ai-records",
  store: "records",
  keyPath: "id",
  records: [],
};
let counter = 0,
  records = [];
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    original.slice(original.indexOf("interface LocalAiRecordInput")) +
      "\n" +
      backup.slice(
        backup.indexOf("const mergeIdbRecords ="),
        backup.indexOf("const openStoreDb ="),
      ),
  ) +
    "\n;({appendLocalAiRecord,getLocalAiRecordPage,getLocalAiRecordSummary,getLocalAiRecordSceneOptions,mergeIdbRecords})",
  {
    createLocalEntityId: () => -++counter,
    nowIso: () => new Date(Date.UTC(2026, 0, 5, 0, counter * 35)).toISOString(),
    withRecordStore: async (db, store, key, mode, run) =>
      run({
        getAll: () => [...records],
        put: (r) => records.push(r),
        delete: (id) => {
          records = records.filter((r) => r.id !== id);
        },
      }),
  },
);
for (let i = 0; i < 1003; i++)
  await api.appendLocalAiRecord({
    recordType: i % 2 ? "text" : "image",
    scene: i % 2 ? "edit" : "cover",
    sceneLabel: i % 2 ? "润色" : "封面",
    modelCode: "-" + (11 + (i % 4)),
    modelName: "墨海" + (i % 5),
    status: [1, 1, 0, 3][i % 4],
    input: "海潮" + i,
    output: "归舟".repeat(i % 7 ? 3 : 1100),
    inputTokens: i % 3,
    outputTokens: i % 4,
    duration: i * 2,
    usageSource: ["reported", "estimated", "unavailable", undefined][i % 4],
  });
table.records = records.map((value) => ({ key: value.id, value }));
const { rows } = readRecordTable(table);
assert.equal(rows.length, 1000);
const restored = {};
writeRecordArchive(restored, rows);
const copy = JSON.parse(new TextDecoder().decode(restored[recordFile]));
const plain = (x) => JSON.parse(JSON.stringify(x));
assert.deepEqual(
  copy.records.map((r) => r.value),
  plain([...records].reverse()),
);
records = copy.records.map((r) => r.value);
assert.deepEqual(
  sceneOptions(rows).map((r) => ({ scene: r.value, label: r.title })),
  plain((await api.getLocalAiRecordSceneOptions()).data[0].items),
);
let checks = 0;
for (const kind of ["", "text", "image"])
  for (const status of ["", 1, 0, 3])
    for (const scene of ["", "edit", "cover"])
      for (const keyWord of ["", "海潮1", "-12", "墨海", "归舟"])
        for (const startTime of ["", "2026-01-06"]) {
          const q = {
            recordType: kind,
            status,
            scene,
            keyWord,
            startTime,
            endTime: startTime ? "2026-01-20" : "",
          };
          const selected = filterRecords(rows, {
            kind: kind === "image" ? "生图 AI" : kind ? "文字 AI" : "",
            status: { 1: "成功", 0: "失败", 3: "已取消" }[status],
            sceneCode: scene,
            keyword: keyWord,
            start: startTime,
            end: q.endTime,
          });
          const summary = summarizeInvocations(selected);
          const expected = (await api.getLocalAiRecordSummary(q)).data;
          assert.deepEqual(summary, {
            total: expected.total,
            success: expected.successTotal,
            failed: expected.failTotal,
            input: expected.inputTokens,
            output: expected.outputTokens,
            unknown: expected.unknownUsageTotal,
          });
          const page = selected.length > 10 ? 2 : 1;
          const list = (
            await api.getLocalAiRecordPage({ ...q, page, size: 10 })
          ).data.list;
          assert.deepEqual(
            recordPage(selected, page, 10).rows.map((r) => [
              r.ledger.id,
              invocationTime(r),
            ]),
            plain(list.map((r) => [r.id, r.createTime])),
          );
          checks++;
        }
const current = copy.records.slice(0, 40);
const additions = api.mergeIdbRecords(
  { name: "ai-records", merge: "add-missing" },
  copy.records,
  current,
);
assert.equal(
  mergeInvocations(rows.slice(0, 40), rows).accepted,
  additions.length,
);
console.log(
  "PASS",
  rev,
  "1003 original calls, 1000 retained, 2000-character previews, stable IDs,",
  checks,
  "page/summary comparisons, scenes, 40 conflicts",
);
