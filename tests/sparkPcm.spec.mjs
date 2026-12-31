import test from "node:test";
import assert from "node:assert/strict";
import { voice, mediaLimit } from "../src/core/sparkMedia.ts";
import { monoPcm } from "../src/core/wave.ts";
import { playPcm, awaitOutput, outputLocked } from "../src/core/sparkAudio.ts";

test("直出只接受规范 44 字节头，支持非零偏移、单帧和 4 MiB", () => {
  for (const n of [1, 104960, (mediaLimit - 44) / 2]) {
    const file = monoPcm(n, 16000);
    const offset = new Uint8Array(file.length + 7);
    offset.set(file, 3);
    assert.equal(voice(offset.subarray(3, 3 + file.length)).pcm16k, true);
  }
  const original = monoPcm(100, 16000);
  for (const index of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const broken = original.slice();
    broken[index] ^= 1;
    assert.throws(() => voice(broken), "offset " + index);
  }
  assert.throws(() => voice(monoPcm(0, 16000)));
  assert.throws(() => voice(monoPcm((mediaLimit - 44) / 2 + 1, 16000)));
  const odd = original.slice(0, -1);
  const header = new DataView(odd.buffer);
  header.setUint32(4, odd.length - 8, true);
  header.setUint32(40, odd.length - 44, true);
  assert.throws(() => voice(odd));
  const truncated = original.slice();
  new DataView(truncated.buffer).setUint32(40, 192, true);
  assert.throws(() => voice(truncated));
});

test("合法非规范音频留在媒体播放器，不能误送原始字节", () => {
  const wav = monoPcm(8, 16000);
  const stereo = wav.slice();
  const fmt = new DataView(stereo.buffer);
  fmt.setUint16(22, 2, true);
  fmt.setUint32(28, 64000, true);
  fmt.setUint16(32, 4, true);
  const padded = new Uint8Array(wav.length + 10);
  padded.set(wav.subarray(0, 36));
  padded.set([74,85,78,75,1,0,0,0,42,0],36);
  padded.set(wav.subarray(36),46);
  new DataView(padded.buffer).setUint32(4, padded.length - 8, true);
  for (const file of [monoPcm(8, 44100), stereo, padded]) {
    assert.equal(voice(file).format, "wav");
    assert.equal(voice(file).pcm16k, false);
  }
  const mp3 = new Uint8Array([255,251,144,100,...new Uint8Array(413)]);
  assert.equal(voice(mp3).format, "mp3");
  assert.ok(!voice(mp3).pcm16k);
});

test("取消后等待真实关闭回执，超时后不再轮询，迟到结果不解锁", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  let reads = 0, closed = false;
  const port = {
    play: () => 7,
    poll(id, stop) {
      assert.equal(id, 7);
      assert.equal(stop, reads++ > 0);
      return closed ? -2 : 1;
    },
  };
  const progress = [];
  const p = playPcm(port, monoPcm(4, 16000), t => progress.push(t));
  p.stop();
  p.stop();
  const result = awaitOutput(p);
  t.mock.timers.tick(2500);
  assert.equal(await result, outputLocked);
  const count = reads;
  closed = true;
  t.mock.timers.tick(10000);
  assert.equal(reads, count);
  assert.equal(p.released(), false);
  assert.deepEqual(progress, [1 / 16000]);
});

test("释放拒绝、桥异常、未知回执及旧播放器清理异常均保持互斥", async () => {
  for (const status of [-5, -20, NaN, null, 4]) {
    const port = { play: () => 1, poll() {
      if (status === null) throw Error();
      return status;
    }};
    const player = playPcm(port, monoPcm(1, 16000), () => {});
    assert.equal(await awaitOutput(player), outputLocked);
  }
  assert.equal(await awaitOutput({done:Promise.resolve(true), released:()=>false}), outputLocked);
  assert.equal(await awaitOutput({done:Promise.reject(Error())}), outputLocked);
});
