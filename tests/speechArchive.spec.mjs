import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial } from "../src/core/library.ts";
import {
  defaultSpeech,
  singaporeBase,
  speechEndpoint,
  speechError,
} from "../src/core/speech.ts";
import {
  mergePresets,
  serializeBank,
  storedBank,
} from "../src/core/speechPresets.ts";
import { readSpeech, writeSpeech } from "../src/exchange/speechArchive.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  readDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";
const key = "ew-speech-profiles",
  cfg = "ew-listening-settings";
const settings = (...profiles) => ({
  [key]: JSON.stringify({ version: 1, profiles }),
});
const active = { engine: "cloud", cloudProfileId: "speech-21" };
const raw = {
  id: "speech-21",
  name: "江南夜雨",
  provider: "aliyun",
  baseUrl: singaporeBase,
  voice: "Serena",
  timeoutMs: 65000,
  apiKey: "fixture-secret",
  secretId: "fixture-id",
  secretKey: "fixture-key",
  appId: "fixture-app",
  updatedAt: 1234,
};
test("语音服务覆盖后经整库 ZIP 和独立 SQLite 回读，配置有效且没有注入凭据", async () => {
  const pkg = unpack(exportArchive(initial()));
  delete pkg.files["local-storage.json"];
  Object.assign(pkg.settings, settings(raw), {
    [cfg]: JSON.stringify({ ...active, rate: 1.35 }),
  });
  const source = pack(pkg),
    a = importArchive(source, "original");
  assert(!JSON.stringify(a.listening).includes("fixture-"));
  assert.equal(a.listening.speech.enabled, true);
  const snapshot = {
    ...a.listening.playback,
    speech: a.listening.speech,
    rows: [],
    fingerprint: String,
  };
  const saved = exportArchive(
    a.data,
    source,
    true,
    true,
    undefined,
    undefined,
    true,
    undefined,
    null,
    snapshot,
  );
  const wire = unpack(saved).settings;
  assert(!wire[key].includes("fixture-"));
  assert.equal(JSON.parse(wire[cfg]).cloudConfigVersion, 1234);
  assert.equal(JSON.parse(wire[cfg]).rate, 1.35);
  const { tables, assets } = prepareDatabase(saved),
    db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const copy = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const b = importArchive(copy.bytes, "sqlite");
    assert.deepEqual(b.listening.speech, a.listening.speech);
    const p = b.listening.speech.profiles[0].profile;
    assert.equal(p.timeoutSeconds, 65);
    assert.equal(p.region, "singapore");
    assert.equal(new URL(speechEndpoint(p)).origin, singaporeBase);
  } finally {
    db.close();
  }
});
test("不将未知地址、请求头、额外参数、停用项或越界超时转换为默认云端请求", () => {
  for (const edit of [
    { enabled: false },
    { headers: "X-Demo" },
    { baseUrl: "https://example.invalid" },
    { extraParams: "{}" },
    { endpoint: "https://example.invalid" },
    { signingHost: "invalid" },
    { timeoutMs: 1000 },
    { timeoutMs: 301000 },
    { voice: "" },
  ]) {
    const bank = readSpeech(settings({ ...raw, ...edit }), active);
    assert.equal(bank.enabled, false);
    assert.equal(bank.skipped, 1);
    assert.equal(bank.profiles.length, 0);
  }
  assert(speechError({ ...defaultSpeech("openai"), region: "singapore" }));
  assert.equal(readSpeech({ [key]: "[" }, active).skipped, 1);
});
test("按 ID 合并，同名不同 ID 可选择，旧版砚舟编号迁移并保持原选择", () => {
  const old = storedBank({
    activeId: "openai-2",
    profiles: [{ ...defaultSpeech("openai"), name: raw.name, id: "openai-2" }],
  });
  assert.equal(old.activeId, "speech-openai-2");
  const incoming = readSpeech(
    settings(raw, { id: old.activeId, provider: "openai", voice: "onyx" }),
    active,
  );
  const profiles = mergePresets(old.profiles, incoming.profiles);
  assert.deepEqual(
    profiles.map((p) => p.name),
    [raw.name, raw.name + " (2)"],
  );
  assert.equal(profiles[0].profile.voice, "alloy");
  const bank = storedBank(serializeBank({ ...incoming, profiles }));
  assert.equal(bank.activeId, raw.id);
  assert.equal(bank.enabled, true);
  assert.deepEqual(bank.profiles, profiles);
});
test("旧 audio 模型仅迁移一次并保留音色覆盖，其他模型不出现在语音列表", () => {
  const models = {
    "ew-local-ai-models": JSON.stringify({
      models: [
        { id: 2, scene: "text" },
        {
          id: 7,
          scene: "audio",
          name: "备用",
          modelCode: "tts-1",
          apiKey: "original-only",
          baseUrl: "https://api.openai.com/v1",
          ttsVoice: "alloy",
        },
      ],
    }),
  };
  const bank = readSpeech(models, {
    engine: "openai-speech",
    cloudModelCode: "7",
    cloudVoice: "nova",
  });
  assert.equal(bank.profiles.length, 1);
  assert.equal(bank.activeId, "legacy-audio-7");
  assert.equal(bank.profiles[0].profile.voice, "nova");
  const out = {};
  const options = writeSpeech(out, bank);
  assert(!out[key].includes("original-only"));
  assert.deepEqual(readSpeech({ ...models, ...out }, options), bank);
});
