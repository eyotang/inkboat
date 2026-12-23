import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { directory, externalFolder, validFolder } from "../src/core/folders.ts";
import { initial, decode } from "../src/core/library.ts";
import { backupDisk, rotationSlot } from "../src/persistence/backupDisk.ts";
import {
  saveIncrement,
  loadIncrement,
} from "../src/persistence/incremental.ts";
import { exportArchive, unpack } from "../src/exchange/archive.ts";

const id = "af".repeat(16),
  folder = "@" + id;
const fingerprint = (text) => createHash("sha256").update(text).digest("hex");
test("本机目录标识与目录名分离，不向旧版全量备份写入授权标识", () => {
  const lib = initial();
  lib.preferences.archiveDir = folder;
  const raw = JSON.stringify(lib);
  assert.equal(decode(raw).preferences.archiveDir, folder);
  assert.equal(directory("/base", folder), folder);
  assert.equal(validFolder(folder), false);
  const pkg = unpack(exportArchive(lib, undefined, true, true));
  assert(!JSON.stringify(pkg.w.settings).includes(id));
  assert(!JSON.stringify(pkg.settings).includes(id));
  for (const path of [
    "@" + id + "/file",
    "@" + id + "\n",
    "@" + id.slice(1),
    "@../tmp",
    "/tmp",
    "@" + id.toUpperCase(),
  ]) {
    assert(!externalFolder(path));
    assert.throws(() => directory("/base", path));
    assert.throws(() => decode(raw.replace(folder, path)));
  }
});
test("外部目录复选时按类型先填空位再轮换最旧文件，不访问超额旧副本", async () => {
  const rows = [
    { slot: 1, time: 900 },
    { slot: 3, time: 800 },
    { slot: 4, time: 400 },
    { incremental: true, slot: 2, time: 100 },
  ];
  let cursor = null;
  const disk = {
    archiveEntries: async () => rows,
    storage: { getItem: async () => cursor },
  };
  const first = (inc) => rotationSlot(disk, folder, "test", 3, inc);
  assert.equal(await first(false), 1);
  assert.equal(await first(true), 0);
  rows.push({ slot: 2, time: 1200 });
  assert.equal(await first(false), 2);
  cursor = "1";
  assert.equal(await first(false), 1);
});
test("外部备份共用增量读写，离线、损坏、畸形路径及无授权宿主不会改写默认目录", async () => {
  const files = new Map();
  let offline = false,
    local = 0;
  const check = (token) => {
    assert.equal(token, id);
    if (offline) throw Error("offline");
  };
  const native = {
    async write(token, name, text) {
      check(token);
      files.set(name, text);
    },
    async read(token, name) {
      check(token);
      if (!files.has(name)) throw Error();
      return files.get(name);
    },
    async reveal(token) {
      check(token);
    },
  };
  const port = {
    fingerprint,
    backupFolder: native,
    atomic: async () => local++,
    readText: async () => local++,
  };
  const disk = backupDisk(port);
  const lib = initial();
  lib.preferences.archiveDir = folder;
  lib.books[0].chapters[0].body = "青山";
  const raw = JSON.stringify(lib);
  assert.equal((await saveIncrement(disk, folder, 0, raw)).writes, 1);
  assert.equal((await saveIncrement(disk, folder, 1, raw)).writes, 0);
  assert.equal(await loadIncrement(disk, folder, 1), raw);
  await disk.reveal(folder);
  const block = [...files.keys()].find((k) => k.startsWith("inkboat-part-"));
  files.set(block, "corrupt");
  await assert.rejects(loadIncrement(disk, folder, 1));
  await assert.rejects(saveIncrement(disk, folder, 1, raw));
  await assert.rejects(disk.readText(folder + "/../outside"));
  await assert.rejects(
    disk.atomic(folder + "/inkboat-auto-1.json", new Uint8Array()),
  );
  await assert.rejects(
    backupDisk({ ...port, backupFolder: undefined }).readText(
      folder + "/inkboat-auto-1.json",
    ),
  );
  offline = true;
  await assert.rejects(disk.atomic(folder + "/inkboat-auto-1.json", raw));
  assert.equal(local, 0);
});
