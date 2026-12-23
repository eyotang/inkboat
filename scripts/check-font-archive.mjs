import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { describeStores } from "../src/exchange/archiveInspection.ts";
import { digest, exportArchive, unpack } from "../src/exchange/archive.ts";
import { initial } from "../src/core/library.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  });
const stores = [
  ...source("storage/full-backup-idb.ts")
    .split("export const IDB_STORES")[1]
    .split("\n]")[0]
    .matchAll(/name: '([^']+)'[\s\S]*?label: '([^']+)'/g),
].map(([, name, label]) => ({ name, label }));
assert.equal(stores.length, 13);
const modal = source("components/FullBackupRestoreModal.vue");
const describe = vm.runInNewContext(
  stripTypeScriptTypes(
    modal.slice(
      modal.indexOf("const describeIdbCounts"),
      modal.indexOf("const idbSummary ="),
    ),
  ) + "\ndescribeIdbCounts",
  { IDB_STORES: stores },
);
for (let mask = 0; mask < 8192; mask++) {
  const counts = Object.fromEntries(
    stores.map(({ name }, i) => [name, mask & (1 << i) ? i + 1 : 0]),
  );
  assert.equal(describeStores(counts), describe(counts) || "无");
}
assert.ok(modal.includes(describeStores(undefined)));
console.log("PASS", rev, "13 stores, 8192 combinations and legacy label");
const code = source("composables/use-imported-fonts.ts");
const oracle = vm.runInNewContext(
  stripTypeScriptTypes(
    code.slice(
      code.indexOf("const MAX_FONT_SIZE"),
      code.indexOf("export const importedFonts"),
    ) +
      code
        .slice(code.indexOf("export async function importFontFile"))
        .replace("export async", "async"),
  ) + "\nimportFontFile",
  {
    fonts: { value: [] },
    loadedFonts: new Map(),
    crypto,
    FontFace: class {
      load() {
        return this;
      }
    },
    initImportedFonts() {},
    loadImportedFont() {},
    saveImportedFont() {},
    document: { fonts: { add() {} } },
  },
);
const body = new Uint8Array(readFileSync("assets/desk/MaShanZheng.ttf")),
  id = digest(body);
const file = new File([body], "MaShanZheng.ttf");
const first = await oracle(file);
const { font, renamed } = await oracle(file, " 山间手记 ");
assert.ok(renamed);
const a = unpack(
  exportArchive(initial(), undefined, true, true, undefined, {
    selected: id,
    rows: [{ id, label: "山间手记", createdAt: first.font.createdAt }],
    bytes: { [id]: body },
    skipped: 0,
  }),
);
assert.deepEqual(
  {
    ...a.fonts[0],
    value: JSON.parse(a.settings["ew-writing-editor"]).fontFamily,
  },
  { ...font },
);
console.log("PASS TTF identity, rename, createdAt and CSS family");
