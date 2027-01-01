import test from "node:test";
import assert from "node:assert/strict";
import { checkAudio, audioUnknown, audioTimeout } from "../src/core/sparkAudio.ts";
import { sparkDrop, isPathInsertion } from "../src/core/sparkDrop.ts";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
test("WAV 只检查对应解析插件，MP3 可用备选解码器，检查工具缺失可回退", async () => {
  const calls = [];
  assert.equal(
    await checkAudio("wav", async (name) => {
      calls.push(name);
      return true;
    }),
    "",
  );
  assert.deepEqual(calls, ["giostreamsrc", "decodebin", "audioconvert", "audioresample", "volume", "autoaudiosink", "wavparse"]);
  for (const format of ["wav", "mp3"]) {
    assert.match(await checkAudio(format, async name => name !== "autoaudiosink"), /未检测到 autoaudiosink.*gst-plugins-good/);
    assert.equal(await checkAudio(format, async () => { throw { code: "ETIMEDOUT" }; }), audioTimeout);
  }
  assert.match(await checkAudio("mp3", async name => name !== "giostreamsrc"), /giostreamsrc/);
  assert.match(
    await checkAudio("wav", async () => false),
    /wavparse.*gst-plugins-good/,
  );
  assert.equal(
    await checkAudio("mp3", async (name) => name !== "mpg123audiodec"),
    "",
  );
  assert.match(
    await checkAudio("mp3", async () => false),
    /mpegaudioparse.*mpg123audiodec/,
  );
  assert.equal(
    await checkAudio("mp3", async () => {
      throw Error();
    }),
    audioUnknown,
  );
});
test(
  "Omarchy 检查可独立运行，不安装文件，缺失、完整、仅缺 MP3 均有反馈",
  { skip: process.platform === "win32" },
  () => {
    const root = mkdtempSync(join(tmpdir(), "inkboat-gst-")),
      bin = join(root, "bin");
    mkdirSync(bin);
    const run = (mode, locale = "C") =>
      spawnSync("/bin/sh", ["packaging/install.sh", "--check-audio"], {
        env: { PATH: bin, HOME: root, MODE: mode, LC_ALL: locale },
        encoding: "utf8",
      });
    writeFileSync(join(bin, "dirname"), "#!/bin/sh\necho packaging\n", {
      mode: 0o755,
    });
    assert.match(run("missing").stderr, /找不到 gst-inspect/);
    writeFileSync(join(bin, "timeout"), '#!/bin/sh\nshift 3\nexec "$@"\n', { mode: 0o755 });
    writeFileSync(
      join(bin, "gst-inspect-1.0"),
      `#!/bin/sh
case "$MODE" in
  all) exit 0 ;;
  owned) [ "$1" != appsink ] || exit 255 ;;
  auto) [ "$1" != autoaudiosink ] || exit 255 ;;
  slow) exit 124 ;;
  mixed) case "$1" in autoaudiosink) exit 255 ;; wavparse) exit 124 ;; esac ;;
  broken) exit 127 ;;
  alt) [ "$1" != mpg123audiodec ] ;;
  *) [ "$1" = wavparse ] ;;
esac
`,
      { mode: 0o755 },
    );
    const owned = run("owned", process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8");
    assert.equal(owned.status, 1);
    assert.match(owned.stderr, /未检测到 appsink，/);
    assert.doesNotMatch(owned.stderr, /autoaudiosink|wavparse/);
    const auto = run("auto");
    assert.equal(auto.status, 1);
    assert.match(auto.stderr, /未检测到 autoaudiosink，/);
    assert.doesNotMatch(auto.stderr, /wavparse|mpegaudioparse/);
    assert.equal(run("alt").status, 0);
    for (const [mode, text] of [["slow", /检查超时/], ["broken", /无法检查/]]) {
      const problem = run(mode);
      assert.equal(problem.status, 1);
      assert.match(problem.stderr, text);
      assert.doesNotMatch(problem.stderr, /未检测到/);
    }
    const mixed = run("mixed");
    assert.equal(mixed.status, 1);
    assert.match(mixed.stderr, /autoaudiosink.*\n.*检查超时/);
    const missing = run("partial");
    assert.equal(missing.status, 1);
    assert.match(
      missing.stderr,
      /autoaudiosink.*mpegaudioparse.*mpg123audiodec.*gst-plugins-good/,
    );
    const complete = run("all");
    assert.equal(complete.status, 0);
    assert.match(complete.stdout, /WAV 和 MP3.*另行确认 PipeWire/);
    const packageScript = readFileSync("scripts/package-native.mjs", "utf8");
    assert.match(packageScript, /gstreamer1.0-plugins-good/);
    assert.match(packageScript, /\/usr\/bin\/gst-inspect-1.0/);
    assert.ok(
      JSON.parse(
        readFileSync("nsh.json"),
      ).capabilities.process.execute.includes("/usr/bin/gst-inspect-1.0"),
    );
  },
);
test("仅接收一个本地文件拖入，支持中文和空格，链接、越界路径及不支持的类型拒绝", () => {
  const input = (uri) => sparkDrop({ uris: [uri], links: [] });
  for (const [ext, kind] of [
    ["WAV", "语音"],
    ["mp3", "语音"],
    ["png", "图片"],
    ["JPEG", "图片"],
    ["webp", "图片"],
    ["inknote", "灵感包"],
  ]) {
    assert.deepEqual(input("file:///tmp/乙%20稿." + ext), {
      kind,
      path: "/tmp/乙 稿." + ext,
    });
  }
  for (const uri of [
    "https://example.invalid/a.wav",
    "file://host/path.png",
    "file:///tmp/../a.mp3",
    "file:///tmp/a%2fb.mp3",
    "file:///tmp/%00.jpg",
    "file:///%zz.png",
    "file:///tmp/a.txt",
    "file:///tmp/a.md",
    "file:///tmp/file.pdf",
  ])
    assert.throws(() => input(uri));
  assert.throws(() =>
    sparkDrop({ uris: ["file:///a.png", "file:///b.jpg"], links: [] }),
  );
  assert.throws(() =>
    sparkDrop({ uris: ["file:///a.png"], links: ["https://example.invalid"] }),
  );
});
test("文本框收到的拖放路径不进入灵感，正文前后和选区替换均保护", () => {
  for (const path of [
    "file:///tmp/甲.png",
    "/tmp/乙 稿.WAV",
    "/tmp/x.mp3\n",
    "/tmp/a.inknote",
    "C:\\Docs\\a.webp",
  ]) {
    assert.ok(isPathInsertion("", path));
    assert.ok(isPathInsertion("文字", "文" + path + "字"));
    assert.ok(isPathInsertion("原稿".repeat(60), path));
  }
  for (const text of [
    "一段天气",
    "我的照片.jpg",
    "短句 / 大海",
    "https://example.invalid/chapter.png",
  ])
    assert.equal(isPathInsertion("", text), false);
});
