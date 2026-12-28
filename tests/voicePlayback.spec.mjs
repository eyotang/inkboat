import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  utimes,
  symlink,
  lstat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wave } from "../src/core/wave.ts";
import {
  monitorVoice,
  diagnoseVoice,
  audioUnknown,
} from "../src/core/sparkAudio.ts";
import { sweepSpeech, writeSpeech } from "../src/platform/speechFiles.ts";

function host(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const done = Promise.withResolvers();
  const stop = t.mock.fn(),
    started = t.mock.fn();
  let position;
  const player = monitorVoice((progress) => {
    position = progress;
    return { done: done.promise, stop };
  }, started);
  return {
    player,
    started,
    stop,
    position,
    end: done.resolve,
    tick: (ms) => t.mock.timers.tick(ms),
  };
}
test("无正向进度在第 5 秒停止一次，旧进度和结束回调无效", async (t) => {
  const h = host(t);
  h.position(0);
  h.tick(4999);
  h.position(NaN);
  h.position(0);
  assert.equal(h.stop.mock.callCount(), 0);
  h.tick(1);
  assert.equal(await h.player.done, "startup");
  h.position(1);
  h.end(true);
  h.player.stop();
  assert.equal(h.stop.mock.callCount(), 1);
  assert.equal(h.started.mock.callCount(), 0);
});
test("进度持续前进不设总时限，重复旧进度不能掩盖中途卡住", async (t) => {
  const h = host(t);
  for (let i = 1; i <= 600; i++) {
    h.tick(1000);
    h.position(i);
  }
  assert.equal(h.started.mock.callCount(), 1);
  assert.equal(h.stop.mock.callCount(), 0);
  h.tick(19000);
  h.position(600);
  h.position(590);
  h.tick(1000);
  assert.equal(await h.player.done, "stalled");
  assert.equal(h.stop.mock.callCount(), 1);
});
test("短语音可在第一次进度前自然结束，取消后不接收迟到事件", async (t) => {
  const h = host(t);
  h.end(true);
  assert.equal(await h.player.done, "end");
  h.tick(50000);
  assert.equal(h.stop.mock.callCount(), 0);
  const pending = monitorVoice(
    () => ({ done: new Promise(() => {}), stop: h.stop }),
    h.started,
  );
  pending.stop();
  h.tick(50000);
  assert.equal(await pending.done, "cancelled");
  assert.equal(h.stop.mock.callCount(), 1);
});
test("诊断无响应或检查器抛错均不能声称缺插件", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = diagnoseVoice(() => new Promise(() => {}));
  t.mock.timers.tick(1200);
  assert.equal(await pending, audioUnknown);
  assert.equal(
    await diagnoseVoice(async () => {
      throw Error();
    }),
    audioUnknown,
  );
});

const folder = () => mkdtemp(join(tmpdir(), "inkboat-voice-"));
const name = (ext = "mp3") => "speech-" + crypto.randomUUID() + "." + ext;
const day = 86400000;
const mp3 = new Uint8Array([255, 251, 144, 100, ...new Uint8Array(413)]);
const wav = wave(0.1, (t) => 0.1 * Math.sin(t * 2000));
const marker = "inkboat-speech-v1";
test("重开只回收本应用陈旧临时音频，避开原件、正文、其他实例和未知文件", async () => {
  const root = await folder(),
    now = Date.now(),
    old = new Date(now - 2 * day);
  const file = (n) => join(root, n);
  async function add(n, data = mp3, stale = true) {
    await writeFile(file(n), data);
    if (stale) await utimes(file(n), old, old);
    return n;
  }
  const abandoned = await add(name()),
    long = await add(name("wav"), wav);
  const dead = await add(long + ".live", marker);
  const other = await add(name());
  await add(other + ".live", marker, false);
  const unknown = await add(name());
  await add(unknown + ".live", "unknown");
  await add(name(), mp3, false);
  await add(name("wav"), mp3);
  await add(name(), "正文".repeat(100));
  await add("speech-draft.mp3");
  await add("speech-11111111-1111-1111-1111-111111111111.mp3");
  const source = await add("spark-" + "a".repeat(64) + ".bin");
  const book = await add("library.v1", JSON.stringify({ title: "原稿" }));
  await mkdir(file(name()));
  if (process.platform !== "win32") {
    await symlink(file(source), file(name()));
    const linked = await add(name());
    await symlink(file(source), file(linked + ".live"));
    await symlink(root, file("linked"));
    await sweepSpeech(file("linked"), now);
    assert.ok((await lstat(file(abandoned))).isFile());
  }
  const expected = (await readdir(root))
    .filter((n) => ![abandoned, long, dead].includes(n))
    .sort();
  await sweepSpeech(root, now);
  await sweepSpeech(root, now);
  assert.deepEqual((await readdir(root)).sort(), expected);
  assert.deepEqual(new Uint8Array(await readFile(file(source))), mp3);
  assert.deepEqual(JSON.parse(await readFile(file(book), "utf8")), {
    title: "原稿",
  });
});
test("同实例仍在播放的临时文件和刷新标记均受保护，停止清理，不动替换内容", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const root = await folder();
  const active = await writeSpeech(root, { format: "mp3", bytes: mp3 });
  t.mock.timers.tick(300000);
  await sweepSpeech(root, Date.now() + day * 2);
  assert.deepEqual(new Uint8Array(await readFile(active.path)), mp3);
  assert.equal(await readFile(active.path + ".live", "utf8"), marker);
  await active.release();
  assert.deepEqual(await readdir(root), []);
  const changed = await writeSpeech(root, { format: "wav", bytes: wav });
  await writeFile(changed.path, "不能清理的新稿");
  await changed.release();
  assert.equal(await readFile(changed.path, "utf8"), "不能清理的新稿");
});
