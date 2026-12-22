import assert from "node:assert/strict";
import test from "node:test";
import { challengeWave } from "../src/core/challengeSound.ts";
import { decode, initial } from "../src/core/library.ts";

function samples(cue, seconds) {
  let seed = 17;
  const buffer = Buffer.from(
    challengeWave(cue, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }),
  );
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
  assert.equal(buffer.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(buffer.readUInt16LE(20), 1);
  assert.equal(buffer.readUInt16LE(22), 1);
  assert.equal(buffer.readUInt32LE(24), 44100);
  assert.equal(buffer.readUInt16LE(34), 16);
  assert.equal(buffer.readUInt32LE(40), buffer.length - 44);
  assert.equal(buffer.length - 44, seconds * 44100 * 2);
  return Array.from(
    { length: seconds * 44100 },
    (_, i) => buffer.readInt16LE(44 + i * 2) / 32767,
  );
}
const energy = (a) => Math.sqrt(a.reduce((v, s) => v + s * s, 0) / a.length);
const rises = (a) => a.filter((s, i) => s > 0 && a[i - 1] <= 0).length;

test("警报持续 100 毫秒共 80 个周期，恢复提示在 200 毫秒内升调并淡出", () => {
  const beep = samples("beep", 0.1),
    recover = samples("recover", 0.2);
  assert.equal(rises(beep), 80);
  assert.ok(energy(beep) > 0.7 && energy(beep) < 0.71);
  assert.ok(rises(recover.slice(0, 2205)) <= 18);
  assert.ok(rises(recover.slice(-2205)) >= 26);
  assert.ok(energy(recover.slice(-2205)) < energy(recover.slice(0, 2205)) / 4);
  assert.ok(Math.abs(recover.at(-1)) < 0.0001);
});
test("爆炸声持续 3 秒，高频和响度先后衰减，不截断尾音", () => {
  const blast = samples("blast", 3);
  const head = blast.slice(0, 11025),
    middle = blast.slice(44100, 55125),
    tail = blast.slice(-11025);
  assert.ok(energy(head) > 0.1);
  assert.ok(energy(middle) < energy(head) / 3);
  assert.ok(energy(tail) > 0 && energy(tail) < energy(middle) / 10);
  assert.ok(rises(head) > rises(middle) * 3);
  assert.ok(rises(middle) > rises(tail));
  assert.ok(Math.abs(blast.at(-1)) < 0.001);
});
test("新旧书库默认关闭，只接受砚舟五档停笔偏好", () => {
  const lib = initial();
  assert.equal(lib.preferences.challenge, 0);
  delete lib.preferences.challenge;
  const read = () => decode(JSON.stringify(lib)).preferences.challenge;
  assert.equal(read(), 0);
  for (const n of [0, 10, 20, 60, 300]) {
    lib.preferences.challenge = n;
    assert.equal(read(), n);
  }
  for (const bad of [-1, 2, 90, 3000, "60"]) {
    lib.preferences.challenge = bad;
    assert.throws(read, /挑战设置异常/);
  }
});
