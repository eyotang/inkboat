import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { initial } from "../src/core/library.ts";
import {
  exportArchive,
  unpack,
  importArchive,
} from "../src/exchange/archive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  })
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "");
const code =
  stripTypeScriptTypes(
    source("storage/local-skin.ts") + "\n" + source("stores/theme.ts"),
  ) + "\n;useThemeStore()";
function original(settings, records) {
  const store = {
    put(value, key) {
      records.set(key, value);
    },
    get(key) {
      return records.get(key);
    },
    delete(key) {
      records.delete(key);
    },
  };
  return vm.runInNewContext(code, {
    ...Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => ["bg" + (i + 1), "file" + i]),
    ),
    defineStore: (_, factory) => factory,
    ref: (value) => ({ value }),
    watch() {},
    document: {
      documentElement: {
        classList: { add() {}, remove() {} },
        style: { setProperty() {} },
      },
    },
    withRecordStore: async (db, table, _id, _mode, run) => {
      assert.equal(db, "ew-skin-store");
      assert.equal(table, "kv");
      return run(store);
    },
    appSettings: {
      getItem: (k) => settings[k],
      setItem: (k, v) => (settings[k] = v),
      removeItem: (k) => delete settings[k],
    },
  });
}
const image =
  "data:image/jpeg;base64," + readFileSync("assets/desk/ink.jpg", "base64");
const settings = {},
  records = new Map(),
  api = original(settings, records);
const names = api.skinGroups.flatMap((g) => g.skins.map((s) => s.name));
let count = 0;
for (const theme of Object.keys(api.themeConfigs)) {
  for (const name of [...names, "自定义背景"]) {
    api.switchTheme(theme);
    if (name === "自定义背景") await api.setCustomSkin(image);
    else api.switchSkin(name);
    const d = initial();
    Object.assign(d.preferences, {
      skin: name,
      theme: theme === "dark" ? "dark" : "light",
      paperTone: theme === "dark" ? "new" : theme,
    });
    const bytes = exportArchive(
      d,
      undefined,
      true,
      true,
      undefined,
      undefined,
      true,
      undefined,
      name === "自定义背景" ? image : null,
    );
    const pkg = unpack(bytes);
    for (const key of Object.keys(settings))
      assert.equal(pkg.settings[key], settings[key]);
    const table = pkg.files["idb/skin.json"];
    const saved = new Map(
      table
        ? JSON.parse(new TextDecoder().decode(table)).records.map(
            ({ key, value }) => [key, value],
          )
        : [],
    );
    assert.deepEqual(saved, records);
    const reopened = original(pkg.settings, saved);
    reopened.initTheme();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(reopened.currentTheme.value, theme);
    assert.equal(reopened.currentSkinObj.value.name, name);
    if (name === "自定义背景")
      assert.equal(reopened.currentSkinObj.value.img, image);
    const restored = importArchive(bytes, "probe");
    assert.equal(restored.data.preferences.skin, name);
    assert.equal(restored.appearance.image, records.get("customSkinImage"));
    count++;
  }
  console.log("PASS", theme, names.length, "stock + custom");
}
assert.equal(count, 36);
console.log(
  "PASS",
  rev,
  count,
  "combinations using original theme store and local skin adapter",
);
