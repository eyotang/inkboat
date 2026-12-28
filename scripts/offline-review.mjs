// Isolated, desktop-layout review, without updater, user data or networking.
import {
  mkdirSync,
  mkdtempSync,
  cpSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pocketNote } from "../src/core/pocketNote.ts";
import { wave } from "../src/core/wave.ts";
import { notePacket, mediaURL } from "../src/core/sparkMedia.ts";
const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(resolve(tmpdir(), "inkboat-review-"));
const home = resolve(dir, "home");
mkdirSync(home);
const config = JSON.parse(readFileSync(resolve(root, "nsh.json")));
config.id = "local.inkboat.review" + Date.now();
config.capabilities.network = { hosts: [] };
delete config.capabilities.webview;
delete config.capabilities.openUrl;
let helper = "";
if (process.platform === "darwin") {
  const binary = resolve(dir, "inkboat-study");
  const build = spawnSync(
    "/usr/bin/swiftc",
    [
      "-module-cache-path",
      resolve(dir, "cache"),
      resolve(root, "scripts/mac-study.swift"),
      "-o",
      binary,
    ],
    { stdio: "inherit" },
  );
  if (build.status === 0) {
    config.capabilities.process.execute.push(binary);
    helper =
      'import { studyHelper } from "./src/platform/studyScan";studyHelper.path=' +
      JSON.stringify(binary) +
      ";\n";
  }
}
writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
for (const file of ["src", "vendor", "assets"])
  cpSync(resolve(root, file), resolve(dir, file), { recursive: true });
writeFileSync(
  resolve(dir, "App.tsx"),
  helper +
    'import { start } from "./src/entry/start"; start(undefined,"desktop");\n',
);
const samples = resolve(dir, "samples");
mkdirSync(samples);
const audio = wave(0.6, (t) => 0.08 * Math.sin(2 * Math.PI * 440 * t));
writeFileSync(resolve(samples, "tone.wav"), audio);
writeFileSync(
  resolve(samples, "sample.inknote"),
  notePacket("#测试 海雾", mediaURL("语音", audio)),
);
writeFileSync(resolve(samples, "bad.inknote"), "{");
writeFileSync(resolve(samples, "pocket.html"), pocketNote);
writeFileSync(
  resolve(samples, "catalog.json"),
  JSON.stringify(
    {
      format: "inkboat-catalog/1",
      books: [
        {
          title: "北港",
          author: "林岚",
          year: "2025",
          source: "测试目录",
          rights: "合成条目",
        },
        { title: "南港", author: "舟", source: "测试目录", rights: "合成条目" },
      ],
    },
    null,
    2,
  ),
);
writeFileSync(
  resolve(samples, "pixel.png"),
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
console.log(dir);
if (!process.argv.includes("--stage")) {
  const result = spawnSync(
    process.env.NSH_BIN || "nsh",
    ["run", "--target", process.platform === "darwin" ? "macos" : "linux"],
    {
      cwd: dir,
      stdio: "inherit",
      env: {
        ...process.env,
        HOME: home,
        CFFIXED_USER_HOME: home,
        XDG_DATA_HOME: resolve(home, "data"),
        XDG_CONFIG_HOME: resolve(home, "config"),
        XDG_CACHE_HOME: resolve(home, "cache"),
      },
    },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
