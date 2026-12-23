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
import { readModels, writeModels } from "../src/exchange/modelArchive.ts";
import { mergeModels, textGroups } from "../src/core/modelBank.ts";
const values = {},
  key = "ew-local-ai-models";
const backup = src("storage/full-backup.ts");
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    src("storage/local-ai-models.ts") +
      "\n" +
      backup.slice(
        backup.indexOf("const mergeAiModels ="),
        backup.indexOf("/** 备份里的键"),
      ),
  ) +
    "\n;({mergeAiModels,listLocalAiModels,getLocalAiModelSecret,getLocalAiPreference,resolveLocalAiFallbackModel})",
  { appSettings: { getItem: (k) => values[k] }, parseJson: JSON.parse },
);
const presets = [
  ...src("views/Writing/components/AiModelSettingsPane.vue").matchAll(
    /provider: '([^']+)', baseUrl: '([^']+)'/g,
  ),
];
assert.equal(presets.length, 12);
for (const [, provider, baseUrl] of presets) {
  const rows = [120, 300, 600].map((testWaitSeconds, i) => ({
    provider,
    baseUrl,
    scene: "text",
    protocol: "openai_compatible",
    id: -i - 1,
    name: "模型" + i,
    modelCode: "model-" + i,
    apiKey: "synthetic",
    maxContext: 32768,
    maxOutputTokens: 4096,
    thinking: ["on", "off", "default"][i],
    testWaitSeconds,
    sort: i,
    status: i ? 1 : 0,
    createTime: "2025-01-02T03:04:05.000Z",
  }));
  rows.push({
    ...rows[1],
    id: -4,
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    scene: "image",
    sort: 4,
  });
  const preferences = {
    ...Object.fromEntries(textGroups.map((k, i) => [k, i % 2 ? "-2" : "-3"])),
    image_generation: "-4",
  };
  values[key] = JSON.stringify({ version: 1, models: rows, preferences });
  const bank = readModels(values).bank;
  assert.equal(bank.text.length, 3, provider);
  writeModels(values, bank);
  assert(!values[key].includes("synthetic"));
  assert.equal((await api.listLocalAiModels()).data.length, 4);
  for (const row of rows) {
    const copy = api.getLocalAiModelSecret(row.id);
    for (const field of [
      "id",
      "name",
      "scene",
      "provider",
      "baseUrl",
      "modelCode",
      "status",
      "createTime",
      ...(row.scene === "text"
        ? ["thinking", "maxContext", "maxOutputTokens", "testWaitSeconds"]
        : []),
    ])
      assert.equal(copy[field], row[field], provider + " " + field);
  }
  for (const [name, id] of Object.entries(preferences))
    assert.equal(api.getLocalAiPreference(name), id);
  assert.equal(api.resolveLocalAiFallbackModel("text"), "-2");
  const local = JSON.stringify({
    version: 1,
    models: [{ ...rows[1], name: "保留" }],
    preferences: { text_assist: "-2" },
  });
  const expected = JSON.parse(api.mergeAiModels(local, values[key]));
  const merged = mergeModels(readModels({ [key]: local }).bank, bank);
  writeModels(values, merged.bank);
  assert.deepEqual(JSON.parse(values[key]).preferences, expected.preferences);
  assert.deepEqual(
    JSON.parse(values[key]).models.map((p) => [p.id, p.name]),
    expected.models.map((p) => [p.id, p.name]),
  );
}
console.log(
  "PASS",
  rev,
  "12 presets × 3 text models, image, 9 defaults, fallback and same-ID merge",
);
