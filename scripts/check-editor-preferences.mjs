import { referenceUrl } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
function reviewed(file, start, end, hash) {
  const source =
    readFileSync(
      new URL("src/" + file, referenceUrl),
      "utf8",
    )
      .split("\n")
      .slice(start - 1, end)
      .join("\n") + "\n";
  assert.equal(createHash("sha256").update(source).digest("hex"), hash);
  return source;
}
import { initial, typingEffects } from "../src/core/library.ts";
import { typingSounds } from "../src/core/typingSound.ts";
import {
  editorPreferences,
  applyEditorPreferences,
} from "../src/exchange/editorPreferences.ts";
const source =
  reviewed(
    "config/typing-sounds.ts",
    1,
    14,
    "1efc432df2369613ad31408892e065e3ec636352d7e18cfe6ca831b434aba8dc",
  ) +
  reviewed(
    "storage/writing-storage.ts",
    180,
    206,
    "27fc7399360f9981685e2e23635c5b75f9123a6807d8d84748fe5e414004e716",
  ) +
  reviewed(
    "storage/full-backup.ts",
    142,
    149,
    "572d926ad7c90eda3351b9b323291e20184e2d61cd8f731aa34801df3e879da4",
  ) +
  reviewed(
    "storage/full-backup.ts",
    485,
    493,
    "924fb5d760c9adc17624c7221face67cf9c524d2694fe91511e3e47874125d2d",
  );
const ref = runInNewContext(
  stripTypeScriptTypes(source.replaceAll("export ", "")) +
    "\n;({normalizeLocalWritingSettings,preserveMachineSettings,TYPING_SOUND_OPTIONS})",
  { LOCAL_SETTINGS_KEY: "localWritingSettings" },
);
assert.deepEqual(
  JSON.parse(JSON.stringify(ref.TYPING_SOUND_OPTIONS)),
  typingSounds.map(({ label, value }) => ({ label, value })),
);
for (const sound of typingSounds) {
  let count = 0;
  for (const effect of typingEffects)
    for (const challenge of [0, 10, 20, 60, 300])
      for (const minutes of [10, 20, 30]) {
        const p = initial().preferences;
        Object.assign(p, {
          challenge,
          tone: sound.tone,
          typingEffect: effect.value,
          minutes,
          copies: minutes + 1,
          autoBackup: minutes !== 20,
          archiveDir: "当前目录",
        });
        const settings = {},
          rows = [];
        editorPreferences(settings, rows).save(p, true);
        const normalized = ref.normalizeLocalWritingSettings(
          JSON.parse(rows[0].value),
        );
        assert.equal(normalized.typingSound, sound.value);
        assert.equal(normalized.typingEffect, effect.value);
        assert.equal(
          normalized.selfDestructMode,
          { 0: "off", 10: "10s", 20: "20s", 60: "1m", 300: "5m" }[challenge],
        );
        assert.equal(normalized.backupInterval, minutes + "m");
        assert.equal(normalized.backupRetention, p.copies);
        assert.equal(normalized.backupEnabled, p.autoBackup);
        assert.equal(normalized.backupDir, "");
        const machine = ref.preserveMachineSettings(rows, {
          backupDir: "当前目录",
        });
        const remote = ref.preserveMachineSettings(rows, {
          backupDir: "其他目录",
        });
        const current = initial().preferences;
        current.archiveDir = "当前目录";
        applyEditorPreferences(current, editorPreferences({}, remote).patch);
        assert.equal(
          current.archiveDir,
          JSON.parse(machine[0].value).backupDir,
        );
        for (const key of [
          "tone",
          "typingEffect",
          "challenge",
          "minutes",
          "copies",
          "autoBackup",
        ])
          assert.equal(current[key], p[key]);
        count++;
      }
  console.log("PASS", sound.label, count, "cases");
}
