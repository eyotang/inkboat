import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import { skins } from "../src/core/skin.ts";
import { encodeSkin } from "../src/core/artistImage.ts";
import { localSkin } from "../src/persistence/localSkin.ts";
import { readAppearance } from "../src/exchange/skinArchive.ts";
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
const image = encodeSkin(
  readFileSync(new URL("../assets/desk/ink.jpg", import.meta.url)),
);
function save(skin = "自定义背景", tone = "yellow", first = true, original) {
  const d = original ? importArchive(original, "arch").data : initial();
  d.preferences.skin = skin;
  d.preferences.paperTone = tone === "dark" ? "new" : tone;
  d.preferences.theme = tone === "dark" ? "dark" : "light";
  return exportArchive(
    d,
    original,
    true,
    true,
    undefined,
    undefined,
    first,
    undefined,
    skin === "自定义背景" ? image : null,
  );
}
test("砚舟四种主题与八张内置图能按原名导入导出", () => {
  for (const tone of ["new", "green", "yellow", "dark"])
    for (const name of skins) {
      const bytes = save(name, tone),
        settings = unpack(bytes).settings,
        p = importArchive(bytes, "probe").data.preferences;
      assert.equal(settings["ew-theme"], tone);
      assert.equal(settings["ew-skin"], name);
      assert.equal(p.skin, name);
      assert.equal(p.theme === "dark" ? "dark" : p.paperTone, tone);
    }
});
test("独立 SQLite 与附件重建自定义图，ZIP 二次导出改用预设后不再携带旧图", async () => {
  const bytes = save(),
    { tables, assets } = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    assert.equal(
      Object.keys(assets).filter((path) => path.startsWith("assets/images/"))
        .length,
      1,
    );
    const pkg = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    const imported = importArchive(pkg.bytes, "probe");
    assert.equal(imported.appearance.image, image);
    assert.equal(imported.data.preferences.skin, "自定义背景");
    assert(!JSON.stringify(imported.data).includes("data:image"));
    const next = unpack(save("竹影清风", "green", true, pkg.bytes));
    assert.equal(next.settings["ew-skin"], "竹影清风");
    assert(!next.files["idb/skin.json"]);
  } finally {
    db.close();
  }
});
test("多批整库只带一份背景，原包批次导出保留图像", () => {
  const first = save(),
    second = save("自定义背景", "yellow", false, first);
  const all = combineArchives([first, second]);
  assert.equal(unpack(all).meta.counts.idb.skin, 1);
  const imported = importArchive(all, "probe");
  assert.equal(imported.appearance.image, image);
  assert.equal(
    importArchive(exportArchive(imported.data, all), "again").appearance.image,
    image,
  );
});
test("未知外观键不改变本机选择，图片缺失或外链回落内置图", () => {
  assert.deepEqual(
    readAppearance({ "ew-skin": "future", "ew-theme": "classic" }, {}).patch,
    {},
  );
  const files = {
    "idb/skin.json": new TextEncoder().encode(
      JSON.stringify({
        records: [
          { key: "customSkinImage", value: "https://invalid.test/image.png" },
        ],
      }),
    ),
  };
  for (const table of [{}, files]) {
    const result = readAppearance({ "ew-skin": "__custom__" }, table);
    assert.equal(result.missing, true);
    assert.equal(result.patch.skin, skins[0]);
    assert.equal(result.image, undefined);
  }
});
test("恢复用独立文件，旧图不被覆盖，拒绝伪造路径和错配文件", async () => {
  const files = new Map(),
    disk = {
      dataDir: "private",
      fingerprintBytes: (bytes) =>
        createHash("sha256").update(bytes).digest("hex"),
      atomic: async (path, bytes) => files.set(path, bytes),
      readBytes: async (path) => files.get(path),
    };
  const store = localSkin(disk);
  const old = await store.write(
    readFileSync(new URL("../assets/desk/paper-grain.png", import.meta.url)),
    async () => {},
    () => true,
  );
  const id = await store.stage(image);
  assert.equal(await store.read(), old);
  assert.equal(await localSkin(disk).read(id), image);
  const data = initial();
  data.preferences.skinFile = "../other";
  assert.throws(() => decode(JSON.stringify(data)), /背景/);
  await assert.rejects(store.read("../other"), /背景/);
  files.set(
    "private/custom-skin-" + id + ".bin",
    files.get("private/custom-skin.bin"),
  );
  await assert.rejects(store.read(id), /校验/);
  assert.equal(await store.read(), old);
});
