import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { menuIds, sideGroups, sideFooter } from "../src/core/home.ts";
import {
  interfacePreferences,
  saveInterfacePreferences,
  applyInterfacePreferences,
} from "../src/exchange/interfacePreferences.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const load = (name) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src/" + name + ".ts"],
    { encoding: "utf8" },
  );
const part = (name, start, end) => {
  const text = load(name),
    i = text.indexOf(start),
    j = end ? text.indexOf(end, i + 1) : text.length;
  assert(i >= 0 && j > i);
  return text.slice(i, j);
};
const code = stripTypeScriptTypes(
  [
    part("config/navigation", "export const navigationGroups"),
    part(
      "utils/ui-typography",
      "export const DEFAULT_UI_FONT_SIZE",
      "export function applyUiFontSize",
    ),
    part(
      "stores/ui-preferences",
      "const STORAGE_KEY",
      "export const useUiPreferencesStore",
    ),
    "globalThis.read=readUiPreferences;globalThis.ids=navigationGroups.map(group=>group.items.map(i=>i.id))",
  ]
    .join("\n")
    .replaceAll("export ", ""),
);
const key = "ew-ui-preferences";
let raw;
const ctx = {
  appSettings: {
    getItem(k) {
      assert.equal(k, key);
      return raw;
    },
  },
};
vm.runInNewContext(code, ctx);
const groups = [...sideGroups, sideFooter.filter((n) => n !== "设置")];
assert.deepEqual(
  JSON.parse(JSON.stringify(ctx.ids)),
  groups.map((g) => g.map((n) => menuIds[n])),
);
const names = groups.flat(),
  ids = names.map((n) => menuIds[n]);
assert.equal(ids.length, 12);
let checked = 0;
for (let mask = 0; mask < 4096; mask++) {
  const chosen = ids.filter((_, i) => mask & (1 << i));
  for (let size = 12; size <= 20; size++) {
    raw = JSON.stringify({
      uiFontSize: size,
      hiddenMenus: [...chosen, "future", "settings"],
    });
    const original = ctx.read();
    const local = { hiddenHome: ["听书"], scale: 0 };
    applyInterfacePreferences(local, interfacePreferences({ [key]: raw }));
    assert.equal(Math.round(local.scale * 14), original.uiFontSize);
    assert.deepEqual(local.hiddenHome, [
      ...names.filter((_, i) => original.hiddenMenus.includes(ids[i])),
      "听书",
    ]);
    const dest = {};
    saveInterfacePreferences(dest, local, true);
    raw = dest[key];
    const reread = ctx.read();
    assert.equal(reread.uiFontSize, size);
    assert.deepEqual(Array.from(reread.hiddenMenus), chosen);
    checked++;
  }
}
for (const size of [0, 9, 12.4, 12.5, 14.5, 18.9, 21, 999]) {
  raw = JSON.stringify({ uiFontSize: size });
  assert.equal(
    interfacePreferences({ [key]: raw }).font,
    ctx.read().uiFontSize,
  );
}
console.log("PASS", rev, "navigation groups", JSON.stringify(ctx.ids));
console.log(
  "PASS",
  checked,
  "round trips through the reference readUiPreferences (4096 menu subsets x 9 font sizes), 8 bounds and rounding cases",
);
