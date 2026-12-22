import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  databaseStatements,
  readDatabase,
} from "../src/exchange/database.ts";
import {
  interfacePreferences,
  applyInterfacePreferences,
  saveInterfacePreferences,
} from "../src/exchange/interfacePreferences.ts";
const key = "ew-ui-preferences";
test("ZIP 和 SQLite 共用一份界面设置，改侧栏和字号保留原包扩展、统计与位置开关", async () => {
  const pkg = unpack(exportArchive(initial()));
  delete pkg.files["local-storage.json"];
  pkg.settings[key] = JSON.stringify({
    uiFontSize: 19,
    hiddenMenus: ["books", "future", "books", "settings"],
    wordCountMode: "text",
    restoreWritingPosition: false,
    extra: { x: 4 },
  });
  const bytes = pack(pkg);
  const parsed = importArchive(bytes, "A"),
    p = parsed.data.preferences;
  assert.equal(p.scale, 19 / 14);
  assert.deepEqual(p.hiddenHome, ["我的作品"]);
  assert.equal(p.wordCountMode, "text");
  assert.equal(parsed.restoreWritingPosition, false);
  assert.equal(
    unpack(exportArchive(parsed.data, bytes)).settings[key],
    pkg.settings[key],
  );
  p.hiddenHome = ["Agent 写作", "工作流建书", "听书"];
  p.scale = 12 / 14;
  p.wordCountMode = "all";
  const updated = exportArchive(parsed.data, bytes, true, true, {
    enabled: true,
    rows: {},
    fingerprint: String,
  });
  const expected = {
    uiFontSize: 12,
    hiddenMenus: ["agentPi", "workflowBook", "future", "settings"],
    wordCountMode: "all",
    restoreWritingPosition: true,
    extra: { x: 4 },
  };
  assert.deepEqual(JSON.parse(unpack(updated).settings[key]), expected);
  const db = new DatabaseSync(":memory:");
  try {
    const { tables, assets } = prepareDatabase(updated);
    db.exec([...databaseStatements(tables)].join(""));
    const result = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    assert.deepEqual(JSON.parse(unpack(result.bytes).settings[key]), expected);
    assert.deepEqual(importArchive(result.bytes, "B").ui, {
      font: 12,
      hidden: ["Agent 写作", "工作流建书"],
    });
  } finally {
    db.close();
  }
});
test("无界面设置不改本机，显式默认值只复位砚舟侧栏并保留砚舟其他入口", () => {
  const p = initial().preferences;
  Object.assign(p, {
    hiddenHome: ["首页", "备份与恢复"],
    scale: 20 / 14,
    hiddenMenus: 3,
  });
  for (const raw of [
    undefined,
    "broken",
    "null",
    "[]",
    '{"wordCountMode":"text"}',
    '{"hiddenMenus":false,"uiFontSize":"20"}',
  ]) {
    applyInterfacePreferences(p, interfacePreferences({ [key]: raw }));
    assert.deepEqual(p.hiddenHome, ["首页", "备份与恢复"]);
    assert.equal(p.scale, 20 / 14);
  }
  const full = unpack(exportArchive(initial(), undefined, true, true)).settings;
  applyInterfacePreferences(p, interfacePreferences(full));
  assert.deepEqual(p.hiddenHome, ["备份与恢复"]);
  assert.equal(p.scale, 1);
  assert.equal(p.hiddenMenus, 3);
  for (const raw of [
    "broken",
    "[]",
    "null",
    '{"hiddenMenus":false,"uiFontSize":"20"}',
  ]) {
    const target = { [key]: raw };
    assert.equal(saveInterfacePreferences(target, p, true), false);
    assert.equal(target[key], raw);
  }
});
