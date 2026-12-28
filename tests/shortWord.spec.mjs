import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { scanKind, extractLocal } from "../src/core/studyScan.ts";
import { readStudyText } from "../src/exchange/documents.ts";
import { initial, decode } from "../src/core/library.ts";
import { stageStudySource } from "../src/core/studyImport.ts";

// Generated from the four synthetic lines below by macOS textutil -convert doc.
const doc = readFileSync(
  new URL("./fixtures/short-word97.doc", import.meta.url),
);
const expected =
  "第一章 海岛\n本地合成书稿，仅用于测试。\n第二章 云层\n潮声渐远。";
const reject = async (tool) => {
  assert.equal(tool, "antiword");
  throw Error("not a Word Document");
};
const load = (bytes, run = reject, controller = new AbortController()) =>
  extractLocal(
    scanKind("sample.doc", bytes),
    false,
    run,
    controller.signal,
    () => {},
    false,
    bytes,
  );
test("合法短 DOC 在 antiword 拒绝或无字时读出完整正文并分章冷启回读", async () => {
  const result = await load(doc);
  assert.equal(result.text, expected);
  assert.equal((await load(doc, async () => "")).text, expected);
  assert.equal(result.ocr, 0);
  const { value, fingerprint } = readStudyText("sample.doc", result.text, (s) =>
    createHash("sha256").update(s).digest("hex"),
  );
  Array.from(stageStudySource(value, fingerprint));
  value.localBookId = 1;
  const loaded = decode(JSON.stringify({ ...initial(), books: [value] }));
  assert.deepEqual(
    loaded.books[0].chapters.map((c) => c.body),
    ["本地合成书稿，仅用于测试。", "潮声渐远。"],
  );
});
test("不读尾部额外文字、属性、损坏链、加密、无效偏移或已取消的短 DOC", async () => {
  const changed = Buffer.from(doc);
  changed.write("禁止读取", 2116, "utf16le");
  assert.equal((await load(changed)).text, expected);
  for (const mutate of [
    (b) => b.writeUInt32LE(0, 16896),
    (b) => b.writeUInt32LE(0xfffffffa, 48),
    (b) => b.writeUInt32LE(0xfffffffe, 17484),
    (b) => b.writeUInt32LE(0x10000000, 512 + 418),
    (b) => b.writeUInt32LE(0x10000000, 4826 + 15),
    (b) => b.writeUInt32LE(0x10000000, 512 + 76),
    (b) => b.writeUInt16LE(0x0100, 522),
    (b) => b.writeUInt16LE(0x8000, 522),
  ]) {
    const bad = Buffer.from(doc);
    mutate(bad);
    await assert.rejects(load(bad), /DOCX/);
  }
  await assert.rejects(load(doc.subarray(0, 2500)), /DOCX/);
  const c = new AbortController();
  await assert.rejects(
    load(
      doc,
      async () => {
        c.abort();
        throw Error();
      },
      c,
    ),
    /取消/,
  );
});

test("短表流按 mini FAT 读取，回环拒绝，普通 ASCII 压缩段可回读", async () => {
  const mini = Buffer.from(doc);
  // Relocate the first 256 bytes of 1Table to the root mini stream.
  doc.copy(mini, 18944, 4608, 4864);
  mini.writeUInt32LE(256, 17408 + 120);
  mini.writeUInt32LE(0, 17536 + 116);
  mini.writeUInt32LE(256, 17536 + 120);
  [1, 2, 3, 0xfffffffe].forEach((v, i) => mini.writeUInt32LE(v, 18432 + i * 4));
  assert.equal((await load(mini)).text, expected);
  mini.writeUInt32LE(0, 18432);
  await assert.rejects(load(mini), /DOCX/);
  const ascii = Buffer.from(doc),
    plain = "Island\r";
  ascii.writeUInt32LE(0xfffffffd, 16896 + 32 * 4);
  ascii.writeUInt32LE(plain.length, 512 + 76);
  ascii.writeUInt32LE(plain.length, 4826 + 9);
  ascii.writeUInt32LE(0x40000000 + 2 * 1536, 4826 + 15);
  ascii.write(plain, 2048, "ascii");
  assert.equal((await load(ascii)).text, "Island");
});
