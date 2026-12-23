import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { speechProviders } from "../src/core/speech.ts";
import { mergePresets } from "../src/core/speechPresets.ts";
import { readSpeech, writeSpeech } from "../src/exchange/speechArchive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  })
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "");
const values = {},
  key = "ew-speech-profiles";
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    src("config/speech.ts") + "\n" + src("storage/speech-profiles.ts"),
  ) +
    "\n;({defaultSpeechProfile,speechEndpoint,readSpeechProfiles,saveSpeechProfile,migrateLegacySpeechProfiles,mergeSpeechProfiles})",
  {
    appSettings: {
      getItem: (k) => values[k],
      setItem: (k, v) => (values[k] = v),
    },
    flushAppSettings: async () => {},
  },
);
let count = 0;
for (const provider of Object.keys(speechProviders)) {
  for (const t of [5000, 60000, 65000, 300000]) {
    const draft = api.defaultSpeechProfile(provider);
    draft.timeoutMs = t;
    draft.id += "-" + t;
    draft.name += " " + t;
    await api.saveSpeechProfile(draft);
    const bank = readSpeech(values, {
      engine: "cloud",
      cloudProfileId: draft.id,
    });
    const out = {};
    const cfg = writeSpeech(out, bank);
    assert.equal(cfg.cloudProfileId, draft.id);
    assert.equal(cfg.engine, "cloud");
    const previous = values[key];
    values[key] = out[key];
    const actual = api.readSpeechProfiles().at(-1);
    assert.deepEqual(
      JSON.parse(JSON.stringify(actual)),
      JSON.parse(previous).profiles.at(-1),
    );
    assert.equal(api.speechEndpoint(actual), speechProviders[provider].url);
    assert.equal(actual.updatedAt, cfg.cloudConfigVersion);
    values[key] = previous;
    count++;
  }
}
console.log("PASS", rev, count, "provider and timeout combinations");
const profiles = JSON.parse(values[key]).profiles,
  bundle = (profiles) => JSON.stringify({ version: 1, profiles });
const left = bundle(profiles.slice(0, 9)),
  right = bundle(
    profiles.slice(7).map((p) => ({ ...p, name: p.name + " 导入" })),
  );
const combine = (raw) => readSpeech({ [key]: raw }, {}).profiles;
const joined = mergePresets(combine(left), combine(right));
const result = {};
writeSpeech(result, { profiles: joined, enabled: false, activeId: "" });
assert.deepEqual(
  JSON.parse(result[key]),
  JSON.parse(api.mergeSpeechProfiles(left, right)),
);
console.log(
  "PASS",
  joined.length,
  "profiles after merge, local wins both ID conflicts",
);
delete values[key];
values["ew-local-ai-models"] = JSON.stringify({
  models: [
    {
      scene: "audio",
      id: 17,
      name: "潮汐",
      baseUrl: "https://api.openai.com/v1",
      modelCode: "tts-1",
      ttsVoice: "alloy",
      ttsFormat: "mp3",
    },
  ],
});
const listen = {
  engine: "openai-speech",
  cloudModelCode: "17",
  cloudVoice: "nova",
  cloudFormat: "wav",
};
values["ew-listening-settings"] = JSON.stringify(listen);
const legacy = readSpeech(values, listen);
const original = api.migrateLegacySpeechProfiles();
const converted = {};
writeSpeech(converted, legacy);
assert.deepEqual(
  JSON.parse(converted[key]).profiles,
  JSON.parse(JSON.stringify(original)),
);
assert.equal(legacy.activeId, "legacy-audio-17");
console.log("PASS legacy audio model, selected voice and WAV format");
