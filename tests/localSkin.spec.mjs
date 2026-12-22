import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { localSkin } from "../src/persistence/localSkin.ts";
import {
  encodeSkin,
  decodeSkinImage,
  encodeArtistImage,
  decodeArtistImage,
  skinImageLimit,
} from "../src/core/artistImage.ts";
import { skinOpacity, themes } from "../src/core/skin.ts";

const image = (name) =>
  readFileSync(new URL("../assets/desk/" + name, import.meta.url));
const png = image("paper-grain.png"),
  jpg = image("bg7.jpg");
const accept = async () => {},
  active = () => true;
function fixture(dir = "/sandbox") {
  const files = new Map();
  const disk = {
    dataDir: dir,
    storage: {
      getItem: async (k) => files.get(k) ?? null,
      setItem: async (k, v) => files.set(k, v),
      removeItem: async (k) => files.delete(k),
    },
    async atomic(path, bytes) {
      files.set(path, Buffer.from(bytes));
    },
    async readBytes(path) {
      if (!files.has(path))
        throw Object.assign(Error("absent"), { code: "ENOENT" });
      return files.get(path);
    },
  };
  return { files, disk, store: localSkin(disk) };
}
test("桌面背景单独以二进制原子写入，重开可读，移除时清空图像字节", async () => {
  const { files, disk, store } = fixture();
  assert.equal(await store.read(), null);
  const src = await store.write(jpg, accept, active);
  assert.deepEqual([...files.keys()], ["/sandbox/custom-skin.bin"]);
  assert.deepEqual([...files.values()][0], jpg);
  assert.equal(await localSkin(disk).read(), src);
  await store.clear();
  assert.equal([...files.values()][0].length, 0);
  assert.equal(await localSkin(disk).read(), null);
});
test("丢失文件与访问失败区分处理，损坏数据不可传入渲染器", async () => {
  const { disk, store } = fixture();
  disk.readBytes = async () => {
    throw Object.assign(Error("EACCES"), { code: "EACCES" });
  };
  await assert.rejects(store.read(), /EACCES/);
  disk.readBytes = async () => Buffer.alloc(90);
  await assert.rejects(store.read(), /图片/);
});
test("解码失败、数据源切换和磁盘写入失败均保留旧背景", async () => {
  const { disk, store } = fixture();
  const previous = await store.write(png, accept, active);
  let writes = 0;
  disk.atomic = async () => {
    writes++;
    throw Error("ENOSPC");
  };
  await assert.rejects(
    store.write(
      jpg,
      async () => {
        throw Error("decode");
      },
      active,
    ),
    /decode/,
  );
  let current = true;
  assert.equal(
    await store.write(
      jpg,
      async () => {
        current = false;
      },
      () => current,
    ),
    null,
  );
  assert.equal(writes, 0);
  await assert.rejects(store.write(jpg, accept, active), /ENOSPC/);
  assert.equal(writes, 1);
  assert.equal(await store.read(), previous);
});
test("无目录时保存到独立键，禁用外部链接和伪造类型", async () => {
  const { files, store } = fixture(null);
  for (const name of [
    "ink.jpg",
    "paper-grain.png",
    "rice-paper-texture.webp",
  ]) {
    const bytes = image(name);
    await store.write(bytes, accept, active);
    assert.deepEqual(
      Buffer.from(decodeSkinImage(await store.read()).bytes),
      bytes,
    );
  }
  assert.deepEqual([...files.keys()], ["appearance.customSkin"]);
  for (const source of [
    "https://example.invalid/ink.jpg",
    "file:///img.png",
    encodeSkin(png).replace("image/png", "image/jpeg"),
  ]) {
    files.set("appearance.customSkin", source);
    await assert.rejects(store.read(), /图片/);
  }
  await store.clear();
  assert.equal(files.size, 0);
});
test("自定义图正好 10 MiB 可用，多一字节提前拒绝，画师仍限 8 MiB", async () => {
  // Add a valid private ancillary PNG chunk immediately before IEND.
  const chunk = Buffer.alloc(skinImageLimit - png.length);
  chunk.writeUInt32BE(chunk.length - 12);
  chunk.write("ibAt", 4);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  const exact = Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]);
  assert.equal(exact.length, 10485760);
  const src = encodeSkin(exact);
  assert.deepEqual(Buffer.from(decodeSkinImage(src).bytes), exact);
  assert.throws(() => encodeArtistImage(exact, "image/png"), /8 MiB/);
  assert.throws(() => decodeArtistImage(src), /8 MiB/);
  const { store, files } = fixture();
  await assert.rejects(
    store.write(
      Buffer.alloc(10485761),
      async () => {
        throw Error("unreachable");
      },
      active,
    ),
    /10 MiB/,
  );
  assert.equal(files.size, 0);
});
test("原版根页面与书架或书房叠加两次的透明度", () => {
  for (const theme of Object.values(themes)) {
    const a = theme.opacity;
    const twice = (bg, fg) => bg * (1 - a) + fg * a;
    const mix = skinOpacity(a);
    assert.ok(
      Math.abs(230 * (1 - mix) + 22 * mix - twice(twice(230, 22), 22)) < 1e-10,
    );
  }
});
