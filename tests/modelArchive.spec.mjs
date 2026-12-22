import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import { readModels, writeModels } from "../src/exchange/modelArchive.ts";
import { mergeModels, emptyModels, textGroups } from "../src/core/modelBank.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
const key = "ew-local-ai-models";
const row = {
  id: -7,
  scene: "text",
  baseUrl: "https://api.deepseek.com/",
  modelCode: "deepseek-chat",
  apiKey: "source-secret",
  lastError: "source-error",
  name: "书稿",
  thinking: "off",
  testWaitSeconds: 600,
  extraParams: '{"top_k":33}',
  maxContext: 65536,
  maxOutputTokens: 4096,
};
const image = {
  ...row,
  id: -12,
  scene: "image",
  modelCode: "cover",
  baseUrl: "https://api.openai.com/v1",
};
const prefs = {
  ...Object.fromEntries(textGroups.map((group) => [group, "-7"])),
  image_generation: "-12",
};
const settings = (models, preferences = prefs) => ({
  [key]: JSON.stringify({ version: 1, models, preferences }),
});
test("拒绝未知结构，隔离错误地址和参数、无效选择、重复及停用行", () => {
  assert.equal(readModels({}), undefined);
  assert.equal(readModels(settings([{ scene: "audio" }])), undefined);
  for (const value of ["{", "null", '{"version":2,"models":[]}'])
    assert.throws(() => readModels({ [key]: value }), /模型配置/);
  const result = readModels(
    settings([
      { ...row, status: 0 },
      row,
      { ...row, id: 1, baseUrl: "https://example.invalid" },
      { ...row, id: 2, modelCode: "bad", extraParams: '{"headers":"x"}' },
      { ...image, id: -7 },
      { ...image, baseUrl: "https://api.anthropic.com/v1" },
    ]),
  );
  assert.equal(result.skipped, 5);
  assert.equal(result.unbound, 9);
  assert.deepEqual(result.bank.choices, {});
  assert.equal(result.bank.text[0].enabled, false);
});
test("重新导出不带密钥和检测信息，九项选择经过合批和 SQLite 仍指向原模型", async () => {
  const bank = readModels(settings([row, image])).bank;
  assert.equal(Object.keys(bank.choices).length, 8);
  assert.equal(bank.text[0].parameters.extraParams, row.extraParams);
  const zip = (name) => {
    const d = initial();
    d.books[0].name = name;
    return exportArchive(
      d,
      undefined,
      true,
      true,
      undefined,
      undefined,
      true,
      undefined,
      null,
      undefined,
      bank,
    );
  };
  const bytes = combineArchives([zip("一"), zip("二")]);
  assert(!unpack(bytes).settings[key].includes("source-"));
  assert.deepEqual(importArchive(bytes, "zip").models.bank, bank);
  const { tables, assets } = prepareDatabase(bytes),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    assert.deepEqual(importArchive(copy.bytes, "sqlite").models.bank, bank);
  } finally {
    db.close();
  }
});
test("同编号异模型不能误绑定，重复导入保持本机名称与可用性", () => {
  const local = readModels(
    settings([{ ...row, name: "本机", modelCode: "other" }], {}),
  ).bank;
  const incoming = readModels(settings([row, image])).bank;
  const merged = mergeModels(local, incoming);
  assert.equal(merged.kept, 1);
  assert.deepEqual(merged.bank.choices, {});
  assert.equal(merged.bank.text[0].name, "本机");
  assert.deepEqual(mergeModels(merged.bank, incoming).bank, merged.bank);
});
test("本机 Ollama 与兼容模式分开，保留 SD 和附加用途并分配稳定编号", () => {
  const bank = emptyModels();
  bank.text = ["qwen:8b", "[v1] qwen:8b"].map((code) => ({
    code,
    name: "本机",
    enabled: true,
    parameters: { context: 32768, output: 4096, temperature: 0.3, topP: 0.8 },
    wait: 300,
  }));
  bank.choices = { intro: "qwen:8b", text_assist: "[v1] qwen:8b" };
  bank.images.selected = "sd-webui";
  bank.images.sdConfigured = true;
  const a = {},
    b = {};
  writeModels(a, bank);
  writeModels(b, bank);
  assert.deepEqual(a, b);
  const copy = readModels(a).bank;
  assert.equal(new Set(copy.text.map((p) => p.ewId)).size, 2);
  assert.deepEqual(
    copy.text.map(({ ewId, ...p }) => p),
    bank.text,
  );
  assert.deepEqual(copy.choices, bank.choices);
  assert.deepEqual(copy.images, bank.images);
  assert.deepEqual(mergeModels(emptyModels(), copy).bank, copy);
});
