import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { recordingTrack, micRate, micLimit, recordingTime } from "../src/core/sparkRecording.ts";
import { mediaLimit, voice } from "../src/core/sparkMedia.ts";
import { sparkStore } from "../src/persistence/sparkMedia.ts";

function tone(peak, samples = 640) {
  const pcm = new Uint8Array(samples * 2);
  const data = new DataView(pcm.buffer);
  for (let i = 0; i < samples; i++)
    data.setInt16(i * 2, Math.round(peak * Math.sin(i * Math.PI / 16)), true);
  return pcm;
}

test("40 ms 音量窗来自音频采样，不随轮询次数、分包边界或回调间隔变化", () => {
  const t = recordingTrack();
  t.append(tone(0, 640 * 2));
  assert.ok(t.bars().every(v => v === 0));
  const series = [tone(500), tone(2000), tone(24000), tone(0, 640 * 16)];
  const pcm = new Uint8Array(Buffer.concat(series));
  t.append(pcm.subarray(0, 1278));
  assert.ok(t.bars().every(v => v === 0));
  t.append(pcm.subarray(1278, 1280));
  const first = t.bars();
  assert.ok(first.at(-1) > 0);
  for (let n = 0; n < 20; n++) t.append(new Uint8Array());
  assert.deepEqual(t.bars(), first);
  t.append(pcm.subarray(1280));
  const levels = t.bars().slice(-19);
  assert.ok(levels[0] < levels[1] && levels[1] < levels[2]);
  assert.ok(levels[2] > .7 && levels[3] > 0);
  assert.ok(levels.slice(3).every((value, i) => value <= levels[i + 2]));
  assert.equal(levels.at(-1), 0);
  const batched = recordingTrack();
  batched.append(pcm);
  assert.deepEqual(t.bars(), batched.bars());
  assert.equal(t.samples(), 21 * 640);
  assert.equal(recordingTime(t.samples()), "00:00");
  t.append(tone(0, 4 * 640));
  assert.equal(recordingTime(t.samples()), "00:01");
  console.log("40ms RMS display envelope", levels.map(n => +n.toFixed(3)));
});

test("4 MiB 含文件头，拒绝空录音、半采样和越界，支持最大长度回放", () => {
  const track = recordingTrack();
  assert.throws(() => track.wave());
  assert.throws(() => track.append(new Uint8Array(1)));
  track.append(new Uint8Array(micLimit - 2));
  assert.equal(track.full(), false);
  assert.throws(() => track.append(new Uint8Array(4)));
  track.append(new Uint8Array([0, 128]));
  assert.equal(track.full(), true);
  const wav = track.wave();
  assert.equal(wav.length, mediaLimit);
  assert.equal(voice(wav).format, "wav");
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(4, true), mediaLimit - 8);
  assert.equal(view.getUint32(40, true), micLimit);
  assert.equal(view.getInt16(wav.length - 2, true), -32768);
  assert.equal(recordingTime(track.samples()), "02:11");
});

test("真实临时文件落盘，独立进程冷读 WAV 字节及校验，损坏后拒绝播放", async t => {
  const dir = await mkdtemp(join(tmpdir(), "inkboat-synthetic-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const track = recordingTrack();
  const pcm = tone(12000, micRate);
  track.append(pcm);
  const bytes = track.wave();
  assert.deepEqual(bytes.subarray(44), pcm);
  const port = {
    dataDir: dir, readBytes: readFile,
    fingerprintBytes: bytes => createHash("sha256").update(bytes).digest("hex"),
    atomic: async (path, value) => {
      await writeFile(path + ".part", value);
      await rename(path + ".part", path);
    },
  };
  const saved = await sparkStore(port).put("语音", bytes);
  const child = `
    import { createHash } from "node:crypto";
    import { readFile } from "node:fs/promises";
    import { sparkStore } from "./src/persistence/sparkMedia.ts";
    import { voice } from "./src/core/sparkMedia.ts";
    const port = {
      dataDir: process.argv[1], readBytes: readFile,
      fingerprintBytes: bytes => createHash("sha256").update(bytes).digest("hex"),
    };
    const data = await sparkStore(port).read(JSON.parse(process.argv[2]));
    console.log(voice(data).format, data.length, port.fingerprintBytes(data));
  `;
  const result = execFileSync(process.execPath, ["--input-type=module", "-e", child, dir, JSON.stringify(saved)], { encoding: "utf8" }).trim();
  assert.equal(result, "wav 32044 " + port.fingerprintBytes(bytes));
  console.log("cold read", result);
  await writeFile(join(dir, "spark-" + saved.id + ".bin"), bytes.subarray(0, 128));
  await assert.rejects(() => sparkStore(port).read(saved), /校验/);
});
