import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decode, initial } from "../src/core/library.ts";
import { typingSounds, typingWave } from "../src/core/typingSound.ts";

test("新库默认老式打字机，旧库保持静音，拒绝损坏的档位", () => {
  const d = initial();
  assert.equal(d.preferences.tone, 1);
  assert.equal(
    typingSounds.find((t) => t.tone === d.preferences.tone).value,
    "typewriter",
  );
  assert.equal(decode(null).preferences.tone, 1);
  const archive = () => decode(JSON.stringify(d));
  delete d.preferences.tone;
  assert.equal(archive().preferences.tone, 0);
  assert.deepEqual(
    typingSounds.map((t) => t.tone),
    [3, 2, 1, 4, 5, 0],
  );
  for (const t of typingSounds) {
    d.preferences.tone = t.tone;
    assert.equal(archive().preferences.tone, t.tone);
  }
  for (const invalid of [-1, 6, 1.5, "4"]) {
    d.preferences.tone = invalid;
    assert.throws(archive, /外观设置异常/);
  }
});

function pcm(data, duration, channels = 1) {
  const bytes = Buffer.from(data);
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), channels);
  assert.equal(bytes.readUInt32LE(24), 44100);
  assert.equal(bytes.readUInt32LE(28), 44100 * channels * 2);
  assert.equal(bytes.readUInt16LE(32), 2 * channels);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString("ascii", 36, 40), "data");
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
  assert.equal(bytes.length - 44, 2 * channels * Math.round(44100 * duration));
  const values = [];
  for (let i = 44; i < bytes.length; i += 2)
    values.push(Math.abs(bytes.readInt16LE(i)));
  assert.ok(Math.max(...values.slice(-channels * 10)) < 100);
  return values.reduce((peak, x) => Math.max(peak, x), 0);
}

test("三种合成音效使用 44.1 kHz PCM，青轴 50 ms、茶轴 60 ms、老式打字机 80 ms", () => {
  for (const [type, duration] of [
    ["crisp", 0.05],
    ["drop", 0.06],
    ["typewriter", 0.08],
  ]) {
    const quiet = typingWave(type, () => 0.5);
    const peak = pcm(quiet, duration);
    assert.ok(peak > 1000 && peak < 16000);
    const alternate = typingWave(type, () => 0.93);
    if (type === "typewriter") assert.deepEqual(quiet, alternate);
    else assert.notDeepEqual(quiet, alternate);
  }
});

test("仅打包单发枪声和半秒狗叫，保留原声道并已衰减", () => {
  const sample = (name) =>
    readFileSync(new URL("../assets/typing/" + name + ".wav", import.meta.url));
  const shot = pcm(sample("gunshot"), 0.085);
  const bark = pcm(sample("dog"), 0.5, 2);
  assert.ok(shot > 3000 && shot <= 6554);
  assert.ok(bark > 3000 && bark <= 9176);
});
