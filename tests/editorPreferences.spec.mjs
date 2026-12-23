import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode, typingEffects } from "../src/core/library.ts";
import { typingSounds } from "../src/core/typingSound.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  editorPreferences,
  applyEditorPreferences,
} from "../src/exchange/editorPreferences.ts";
const key = "ew-writing-editor",
  localKey = "localWritingSettings";
function source(editor, local) {
  const pkg = unpack(exportArchive(initial()));
  delete pkg.files["local-storage.json"];
  if (editor !== undefined)
    pkg.settings[key] =
      typeof editor === "string" ? editor : JSON.stringify(editor);
  if (local !== undefined)
    pkg.w.settings.push({ key: localKey, value: JSON.stringify(local) });
  return pack(pkg);
}
const restore = (bytes) =>
  decode(JSON.stringify(importArchive(bytes, "prefs").data));
test("36 组打字音效和动效双向逐项验证，关闭和静音可覆盖其他选项", () => {
  for (const sound of typingSounds)
    for (const effect of typingEffects) {
      const data = initial();
      data.preferences.tone = sound.tone;
      data.preferences.typingEffect = effect.value;
      const bytes = exportArchive(data);
      const row = JSON.parse(unpack(bytes).settings[key] ?? "{}");
      assert.equal(row.typingSound ?? "typewriter", sound.value);
      assert.equal(row.typingEffect ?? "ripple", effect.value);
      const p = restore(bytes).preferences;
      assert.equal(p.tone, sound.tone);
      assert.equal(p.typingEffect, effect.value);
    }
});
test("旧版双存储优先编辑器，按原包写回保留额外字段、原目录及禁用的基准线", () => {
  const bytes = source(
    {
      typingEffect: "cheer",
      typingSound: "none",
      selfDestructMode: "5m",
      typewriterEnabled: false,
      typewriterRatio: 70,
      fontFamily: "本机字体",
      custom: { a: 1 },
    },
    {
      backupDir: "/旧机/书稿",
      typingSound: "drop",
      backupEnabled: false,
      backupRetention: 8,
      backupInterval: "30m",
      lastBackupAt: 99,
    },
  );
  const data = restore(bytes),
    p = data.preferences;
  assert.equal(p.tone, 0);
  assert.equal(p.typingEffect, "cheer");
  assert.equal(p.challenge, 300);
  assert.equal(p.typewriter, 0);
  assert.equal(p.archiveDir, "");
  assert.equal(p.copies, 8);
  assert.equal(p.autoBackup, false);
  assert.equal(p.minutes, 30);
  const old = unpack(bytes),
    same = unpack(exportArchive(data, bytes));
  assert.deepEqual(same.settings, old.settings);
  assert.deepEqual(same.w.settings, old.w.settings);
  Object.assign(p, {
    tone: 3,
    typingEffect: "fire",
    challenge: 0,
    copies: 20,
    minutes: 10,
    archiveDir: "本地",
  });
  const changed = unpack(exportArchive(data, bytes)),
    editor = JSON.parse(changed.settings[key]),
    local = JSON.parse(changed.w.settings[0].value);
  assert.equal(editor.typewriterRatio, 70);
  assert.equal(editor.fontFamily, "本机字体");
  assert.deepEqual(editor.custom, { a: 1 });
  assert.equal(editor.selfDestructMode, "off");
  assert.equal(editor.typingEffect, "fire");
  assert.equal(editor.typingSound, "crisp");
  assert.deepEqual(local, {
    backupDir: "/旧机/书稿",
    typingSound: "crisp",
    backupEnabled: false,
    backupRetention: 20,
    backupInterval: "10m",
    lastBackupAt: 99,
    typingEffect: "fire",
    selfDestructMode: "off",
  });
});
test("旧包仅有本地设置仍可恢复音效，缺失设置不冲掉现有偏好，拒绝改写损坏的记录", () => {
  const data = restore(
    source(undefined, { typingSound: "dogBark", typingEffect: "splash" }),
  );
  assert.equal(data.preferences.tone, 5);
  assert.equal(data.preferences.typingEffect, "splash");
  const patch = editorPreferences(
    {
      [key]: JSON.stringify({
        fontSize: 999,
        fontColor: "invalid",
        typingSound: "x",
        focusMode: 0,
      }),
    },
    [],
  ).patch;
  assert.deepEqual(patch, {});
  const broken = source("{");
  const lib = restore(broken);
  assert.equal(unpack(exportArchive(lib, broken)).settings[key], "{");
  lib.preferences.focusMode = true;
  assert.throws(() => exportArchive(lib, broken), /偏好异常/);
});
test("版式、网格、打字机、面板、手机样式与各开关往返，部分字号应用当前行距", () => {
  const sample = {
    fontSize: 25,
    fontLineHeight: 2.3,
    fontBold: true,
    fontColor: "#123456",
    contentWidth: 93,
    isParagraphGap: false,
    isFirstLineIndent: false,
    rulerStyle: "dashed",
    alignMode: "justify",
    entityHighlightEnabled: false,
    quickPolishToolbarEnabled: false,
    typewriterEnabled: true,
    typewriterRatio: 40,
    focusMode: true,
    rightPanelWidth: 628,
    rightPanelActiveTool: "timeline",
    mobilePreviewWidth: 410,
    mobilePreviewScreenType: "hole",
  };
  const p = restore(source(sample)).preferences;
  assert.equal(p.lineHeight, 58);
  assert.equal(p.grid, true);
  assert.equal(p.rightPanel, "时间线");
  assert.equal(p.shape, "挖孔屏");
  const lib = initial();
  lib.preferences = p;
  assert.deepEqual(
    JSON.parse(unpack(exportArchive(lib)).settings[key]),
    sample,
  );
  applyEditorPreferences(p, { fontSize: 20 });
  assert.equal(p.lineHeight, 46);
});
test("全库合并保留互补的编辑偏好和本地设置，冲突不能静默覆盖", () => {
  const left = source({ fontSize: 20, custom: 1 }, { backupInterval: "20m" });
  const right = source(
    { fontSize: 20, focusMode: true },
    { backupRetention: 7 },
  );
  const merged = restore(combineArchives([left, right]));
  assert.equal(merged.preferences.focusMode, true);
  assert.equal(merged.preferences.fontSize, 20);
  assert.equal(merged.preferences.copies, 7);
  assert.equal(merged.preferences.minutes, 20);
  assert.throws(
    () => combineArchives([left, source({ custom: 2 })]),
    /写作设置冲突/,
  );
  assert.throws(
    () => combineArchives([left, source(undefined, { backupInterval: "30m" })]),
    /写作设置冲突/,
  );
});
