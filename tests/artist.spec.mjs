import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  artistRequest,
  artistRetry,
  artistId,
  orderedArtist,
  artistPageSize,
  artistExample,
  validateArtist,
  sceneLabel,
  getItemTitle,
  getStyleLabel,
  formatTime,
  styleOptions,
} from "../src/core/artist.ts";
import {
  decodeArtistImage,
  encodeArtistImage,
  artistImageLimit,
} from "../src/core/artistImage.ts";
import { initial, decode } from "../src/core/library.ts";
import { singleBook } from "../src/exchange/legacy.ts";
import {
  importArchive,
  exportArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  databaseStatements,
  prepareDatabase,
  verifyDatabase,
  readDatabase,
} from "../src/exchange/database.ts";
import {
  exportArtist,
  artistHistoryJson,
} from "../src/persistence/artistExport.ts";

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const webp =
  "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
const now = "2026-12-20T18:20:31.806Z";
const key = "idb/ai-images.json";
const dir = "idb-blobs/ai-images/";
const parse = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const encode = (x) => new TextEncoder().encode(JSON.stringify(x));
const table = (bytes) => parse(unpack(bytes).files[key]);
const restore = (bytes) => importArchive(bytes, "合成画师样书").data;
const item = (id, extra = {}) => ({
  ...artistRequest(
    "character",
    " 潮生 ",
    " 披蓑衣的青年 ",
    " 不要水印 ",
    "lineart",
  ),
  id,
  status: 1,
  modelName: "离线绘图",
  modelCode: "sd-webui",
  imageUrl: png,
  createTime: now,
  ...extra,
});
function example(rows) {
  const data = initial();
  data.books[0].artist = rows;
  return data;
}
function update(bytes, change) {
  const pkg = unpack(bytes);
  const gallery = parse(pkg.files[key]);
  change(gallery, pkg.files);
  pkg.files[key] = encode(gallery);
  return pack(pkg);
}
async function sqlite(bytes, inspect = () => {}) {
  const { tables, assets } = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    inspect(
      await query(
        "SELECT key,value FROM desktop_records WHERE namespace='ew-local-ai-images/images'",
      ),
      assets,
    );
    return (await readDatabase(query, assets)).bytes;
  } finally {
    db.close();
  }
}

test("画师示例、角色半身像、四种世界地图风格和旧封面重绘均保留原始描述", () => {
  assert.equal(artistPageSize, 20);
  assert.equal(artistExample.name, "林清禾");
  assert.deepEqual(
    artistRequest("character", " 林清禾 ", " 雨巷 ", " 水印 ", "lineart"),
    {
      scene: "character",
      title: "角色立绘：林清禾",
      prompt: "雨巷",
      negativePrompt: "水印",
      style: "",
      size: "",
      quality: "",
    },
  );
  assert.equal(
    artistRequest("character", "", " 雨巷 ", "", "rpg").title,
    "角色立绘",
  );
  assert.deepEqual(
    styleOptions.map((x) => x.value),
    ["parchment", "satellite", "lineart", "rpg"],
  );
  for (const { value, label } of styleOptions) {
    const request = artistRequest(
      "world",
      "不带入姓名",
      " 群岛 ",
      " 不带入负面词 ",
      value,
    );
    assert.deepEqual(request, {
      title: "创世神：世界纲地图",
      scene: "world",
      prompt: "群岛",
      style: value,
      negativePrompt: "",
      size: "",
      quality: "",
    });
    assert.equal(getStyleLabel(value), label);
  }
  const cover = item(-41, {
    title: "  ",
    scene: "cover",
    style: "旧风格",
    prompt: " 灯塔 ",
    size: "768x1024",
    quality: "high",
  });
  assert.equal(getStyleLabel(cover.style), "旧风格");
  assert.equal(getItemTitle(cover), sceneLabel("cover"));
  assert.equal(sceneLabel("world"), "创世神");
  assert.deepEqual(artistRetry(cover), {
    title: "  ",
    scene: "cover",
    prompt: "灯塔",
    style: "旧风格",
    size: "768x1024",
    quality: "high",
    negativePrompt: "不要水印",
  });
  assert.match(formatTime(cover), /^2026-12-\d\d \d\d:\d\d$/);
  assert.equal(formatTime({ createTime: "bad" }), "时间未知");
  const history = [
    item(-1001),
    item(-1002, { createTime: "2026-12-21T00:00:00Z", scene: "cover" }),
  ];
  assert.equal(artistId(history, 1), -1003);
  assert.deepEqual(
    orderedArtist(history, "all").map((x) => x.id),
    [-1002, -1001],
  );
  assert.deepEqual(orderedArtist(history, "cover"), [history[1]]);
  assert.equal(history[0].id, -1001);
});

test("本机 PNG、JPEG 与 WebP 原字节往返，拒绝超限、伪装格式、外链和异常尺寸", () => {
  const jpeg = Uint8Array.from([
    255, 216, 255, 224, 0, 6, 0, 0, 0, 0, 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1,
    17, 0, 255, 217,
  ]);
  for (const [url, extension] of [
    [png, "png"],
    [webp, "webp"],
    [encodeArtistImage(jpeg, "image/jpeg"), "jpg"],
  ]) {
    const decoded = decodeArtistImage(url);
    assert.equal(decoded.extension, extension);
    assert.equal(encodeArtistImage(decoded.bytes, decoded.mime), url);
  }
  const { bytes } = decodeArtistImage(png);
  for (const bad of [
    undefined,
    "https://invalid.example/a.png",
    "file:///a",
    "data:image/svg+xml;base64,PHN2Zz4=",
    png.replace("png", "webp"),
    png + "\n",
    png.slice(0, -4),
    png.replace("png", "jpeg"),
  ])
    assert.throws(() => decodeArtistImage(bad));
  assert.throws(
    () => encodeArtistImage(new Uint8Array(artistImageLimit + 1), "image/png"),
    /8 MiB/,
  );
  new DataView(bytes.buffer).setUint32(16, 50000);
  assert.throws(() => encodeArtistImage(bytes, "image/png"));
});

test("主库及回收站验证画师记录，拒绝错属标记、外链、重复 id 和意外类型", () => {
  const good = item(-7),
    missing = item(-8, { imageUrl: "", status: 0, errorMsg: "图片已过期" });
  validateArtist([good, missing]);
  const data = example([good, missing]);
  assert.deepEqual(
    decode(JSON.stringify(data)).books[0].artist,
    data.books[0].artist,
  );
  for (const invalid of [
    { bookId: 1 },
    { remoteUrl: "https://invalid.example/" },
    { id: 0 },
    { id: "-7" },
    { scene: "unknown" },
    { status: 0 },
    { prompt: 4 },
    { negativePrompt: "\0" },
    { createTime: "bad" },
    { imageUrl: "https://invalid.example/" },
  ]) {
    assert.throws(
      () => decode(JSON.stringify(example([{ ...good, ...invalid }]))),
      /画师|图片/,
    );
  }
  const duplicate = example([good, good]);
  const current = initial();
  current.trash.push({ book: duplicate.books[0], position: 0 });
  assert.throws(() => decode(JSON.stringify(current)), /画师/);
  assert.throws(() => decode(JSON.stringify(duplicate)), /画师/);
  assert.throws(() => validateArtist(null), /画师/);
});

test("下载及可见历史导出仅落在应用目录，文件名清理，JSON 不携带私有字段", async () => {
  const record = item(-7, {
    title: '../灯塔/\\:*?"<>|\0',
    style: "lineart",
    privateData: "不可导出",
  });
  const writes = new Map(),
    disk = {
      dataDir: "/模拟",
      atomic: async (name, data) => writes.set(name, data),
    };
  const file = await exportArtist(disk, record);
  assert.match(
    file,
    /^\/模拟\/[^/\\:*?"<>|\0]+-黑白线稿-\d{8}-[a-f0-9]{8}\.png$/,
  );
  assert.deepEqual(writes.get(file), decodeArtistImage(png).bytes);
  assert.notEqual(file, await exportArtist(disk, record));
  const preview = await exportArtist(disk, record, true);
  assert.match(preview, /\/作品-黑白线稿-/);
  const json = await exportArtist(disk, [record]);
  assert.match(json, /画师-历史图库-\d{8}-.+\.json$/);
  assert.equal(writes.get(json), artistHistoryJson([record]));
  assert.equal(JSON.parse(writes.get(json))[0].imageUrl, png);
  assert.doesNotMatch(writes.get(json), /不可导出/);
  await assert.rejects(exportArtist(disk, []), /暂无/);
  await assert.rejects(exportArtist({ dataDir: null }, record), /不支持/);
  await assert.rejects(
    exportArtist(disk, { ...record, imageUrl: "https://invalid.example/a" }),
    /图片/,
  );
});

test("新建书库按导出书号建立旧版图库和二进制附件，ZIP 及 SQLite 回读，单书不包含图库", async () => {
  const data = example([
    item(-7),
    item(-8, { scene: "world", style: "rpg", imageUrl: webp }),
  ]);
  const b = data.books[0];
  b.localBookId = data.lastBookId = 77;
  const before = structuredClone(data);
  assert.equal(unpack(exportArchive(initial())).files[key], undefined);
  const bytes = exportArchive(data),
    pkg = unpack(bytes);
  assert.deepEqual(data, before);
  assert.equal(pkg.meta.counts.idb["ai-images"], 2);
  assert.equal(pkg.lib.books[0].id, 1);
  const saved = table(bytes);
  assert.equal(saved.db, "ew-local-ai-images");
  assert.equal(saved.store, "images");
  assert.equal(saved.keyPath, "id");
  for (const [i, row] of saved.records.entries()) {
    const { value } = row;
    assert.equal(row.key, b.artist[i].id);
    assert.equal(value.id, row.key);
    assert.equal(value.bookId, 1);
    assert.equal(value.remoteUrl, "");
    assert.equal(value.blob.__ewBlob, true);
    assert.equal(value.blob.entry, dir + i);
    assert.equal(value.imageUrl, undefined);
    assert.deepEqual(
      pkg.files[value.blob.entry],
      decodeArtistImage(b.artist[i].imageUrl).bytes,
    );
  }
  for (const refs of [true, false])
    assert.doesNotMatch(
      JSON.stringify(singleBook(b, refs)),
      /披蓑衣|artist|不要水印/,
    );
  const db = await sqlite(bytes, (records, assets) => {
    assert.equal(records.length, 2);
    for (const row of records) {
      const image = JSON.parse(row.value);
      assert.equal(JSON.parse(row.key), image.id);
      assert.equal(image.blob.kind, "blob");
      assert.ok(assets[image.blob.__ewAsset]);
    }
  });
  for (const result of [bytes, db]) {
    const restored = restore(result);
    assert.equal(restored.books[0].archive.artistProjected, true);
    assert.deepEqual(
      restored.books[0].artist.sort((a, b) => b.id - a.id),
      b.artist,
    );
  }
});

test("原包增量写回保留未知字段、损坏图片与无主封面，单删或清空只影响已投影的本书图", async () => {
  const source = update(
    exportArchive(example([item(-1), item(-2), item(-3)])),
    (gallery, files) => {
      const [first, remote, invalid] = gallery.records;
      first.value.extra = { v: 12 };
      first.extra = "保留";
      remote.value.remoteUrl = "https://invalid.example/expired?token=test";
      delete files[remote.value.blob.entry];
      remote.value.blob = null;
      files[invalid.value.blob.entry] = new Uint8Array([0, 1, 2]);
      const opaque = (n, extra) => ({
        key: n,
        value: { ...first.value, id: n, blob: null, ...extra },
      });
      gallery.records.push(
        opaque(-4, { bookId: null, scene: "cover" }),
        opaque(-5, { bookId: -9000 }),
        opaque(-6, { id: 9 }),
        opaque(-7, { scene: "future" }),
      );
    },
  );
  const before = source.slice();
  const data = restore(source),
    b = data.books[0];
  assert.deepEqual(
    b.artist.map((r) => r.status),
    [1, 0, 0],
  );
  assert.match(b.artist[1].errorMsg, /外链/);
  assert.match(b.artist[2].errorMsg, /原图/);
  assert.doesNotMatch(JSON.stringify(data), /invalid.example|token=test/);
  assert.deepEqual(
    unpack(exportArchive(data, source)).files[key],
    unpack(source).files[key],
  );
  const old = table(source);
  b.artist = [
    b.artist[0],
    b.artist[1],
    item(-4, { scene: "world", style: "rpg" }),
  ];
  const added = exportArchive(data, source);
  assert.deepEqual(source, before);
  const updated = table(added);
  assert.deepEqual(updated.records.slice(0, 2), old.records.slice(0, 2));
  assert.deepEqual(updated.records.slice(2, -1), old.records.slice(3));
  assert.equal(unpack(added).files[dir + 2], undefined);
  assert.equal(updated.records.at(-1).value.scene, "world");
  assert.notEqual(updated.records.at(-1).key, -4);
  const round = restore(await sqlite(added));
  assert.deepEqual(
    round.books[0].artist.map((x) => x.scene),
    ["character", "character", "world"],
  );
  b.artist = [];
  const cleared = exportArchive(data, source);
  assert.deepEqual(table(cleared).records, old.records.slice(3));
  assert.equal(unpack(cleared).files[dir + 0], undefined);
  assert.equal(restore(cleared).books[0].artist, undefined);
  assert.deepEqual(source, before);
});

test("旧砚舟书库首次新增图库不覆盖旧包同号未知数据，未知表和歧义键保持原样", () => {
  const base = exportArchive(example([item(-1)]));
  const data = restore(base),
    b = data.books[0];
  delete b.archive.artistProjected;
  delete b.artist;
  assert.deepEqual(table(exportArchive(data, base)), table(base));
  b.artist = [item(-1, { title: "新图" })];
  const saved = table(exportArchive(data, base));
  assert.deepEqual(saved.records[0], table(base).records[0]);
  assert.equal(saved.records[1].value.title, "新图");
  assert.notEqual(saved.records[1].key, -1);
  const ambiguous = update(base, (t) =>
    t.records.push({ ...t.records[0], key: "-1" }),
  );
  assert.equal(restore(ambiguous).books[0].artist, undefined);
  const unknown = update(base, (t) => (t.db = "new-schema"));
  const unknownData = restore(unknown);
  assert.equal(unknownData.books[0].artist, undefined);
  assert.deepEqual(table(exportArchive(unknownData, unknown)), table(unknown));
  unknownData.books[0].artist = [item(-1)];
  assert.throws(() => exportArchive(unknownData, unknown), /不兼容/);
});

test("跨批重编号同时改书号、图片键、附件路径，保留无主记录且共享图片删除后仍可读", () => {
  function batch(title, url, orphan) {
    const data = example([item(-1, { title, imageUrl: url })]);
    data.books[0].name = title;
    return update(exportArchive(data), (t) => {
      const { value } = t.records[0];
      t.records.push(
        {
          key: -2,
          value: {
            ...value,
            id: -2,
            title: "孤立",
            bookId: orphan,
            blob: null,
          },
        },
        {
          key: -3,
          value: { ...value, id: -3, bookId: null, scene: "cover", blob: null },
        },
      );
    });
  }
  const a = batch("甲", png, 2),
    b = batch("乙", webp, 3);
  const zip = combineArchives([a, b]);
  const data = restore(zip);
  assert.deepEqual(
    data.books.map((x) => [x.name, x.artist.map((i) => [i.title, i.imageUrl])]),
    [
      ["甲", [["甲", png]]],
      ["乙", [["乙", webp]]],
    ],
  );
  const ids = unpack(zip).lib.books.map((x) => x.id);
  assert.ok(!ids.includes(2) && !ids.includes(3));
  const rows = table(zip).records;
  assert.equal(new Set(rows.map((row) => row.key)).size, 6);
  assert.ok(
    rows.every(
      (row) => Number.isSafeInteger(row.key) && row.value.id === row.key,
    ),
  );
  assert.ok(
    rows
      .filter((row) => row.value.title === "孤立")
      .every((row) => !ids.includes(row.value.bookId)),
  );
  assert.equal(rows.filter((row) => row.value.bookId === null).length, 2);
  assert.equal(
    new Set(rows.map((r) => r.value.blob?.entry).filter(Boolean)).size,
    2,
  );
  const shared = combineArchives([a, batch("丙", png, 3)]);
  const combined = restore(shared);
  combined.books[0].artist = [];
  const saved = exportArchive(combined, shared);
  assert.equal(restore(saved).books[1].artist[0].imageUrl, png);
  assert.equal(restore(saved).books[0].artist, undefined);
});
