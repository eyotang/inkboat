import {
  cpSync,
  renameSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const cwd = mkdtempSync(resolve(".tools/restore-restart-")),
  home = process.env.HOME;
const id = "local.inkboat.restore" + Date.now(),
  root = join(home, "Library/Application Support", id);
// Launch Services will relaunch with the normal login home. The unique
// identifier isolates all data, and an existing profile must never be reused.
mkdirSync(root);
writeFileSync(join(root, "phase"), "first");
for (const name of ["src", "vendor", "assets", "App.tsx"])
  cpSync(name, join(cwd, name), { recursive: true });
const conf = JSON.parse(readFileSync("nsh.json", "utf8"));
cpSync("ext", join(cwd, "ext"), {
  recursive: true,
  preserveTimestamps: true,
  filter: (path) => !path.endsWith("/target"),
});
conf.dependencies = { "inkboat-native": { path: "ext/inkboat-native" } };
conf.id = id;
conf.name = "RestartProbe";
conf.capabilities = {
  application: true,
  windows: true,
  audio: true,
  fs: conf.capabilities.fs,
  network: { hosts: [] },
};
writeFileSync(join(cwd, "nsh.json"), JSON.stringify(conf));
const entry = join(cwd, "src/entry/start.tsx");
const source = readFileSync(entry, "utf8");
assert.ok(source.includes("restart: () => Application.restart()"));
writeFileSync(
  entry,
  'import { probe } from "../../probe";\n' +
    source
      .replace("void app.session.load();", "void probe(app);")
      .replace(
        "{ ...desktop, pi, restart:",
        "{ ...desktop, pick:(n)=>desktop.pick(n), pi, restart:",
      ),
);
writeFileSync(
  join(cwd, "probe.ts"),
  readFileSync("tests/RestartHost.fixture", "utf8")
    .replace("TEST_HOME", JSON.stringify(home))
    .replace("TEST_ID", JSON.stringify(id)),
);
console.log("isolated bundle", id, cwd);
execFileSync(
  resolve(".tools/nsh/bin/nsh"),
  ["package", "--target", "macos", "--sign", "-", "--out", join(cwd, "out")],
  { cwd, stdio: "inherit", timeout: 1000000 },
);
const bundle = join(cwd, "out/RestartProbe.app");
const declared = execFileSync(
  "plutil",
  [
    "-extract",
    "CFBundleIdentifier",
    "raw",
    join(bundle, "Contents/Info.plist"),
  ],
  { encoding: "utf8" },
).trim();
assert.equal(declared, id);
const bin = join(bundle, "Contents/MacOS");
const exe = join(bin, readdirSync(bin)[0]);
execFileSync(exe, [], {
  cwd,
  timeout: 40000,
  stdio: "inherit",
});
const read = (name) => readFileSync(join(root, name), "utf8");
const check = () => {
  if (existsSync(join(root, "failed"))) throw Error(read("failed"));
};
check();
assert.equal(read("phase"), "second");
console.log("PASS first process exited after restore", read("report.json"));
for (let i = 0; i < 150 && !existsSync(join(root, "verified")); i++) {
  check();
  await sleep(200);
}
check();
const [book, body, history] = JSON.parse(read("verified"));
assert.equal(book, "海岸来信");
assert.equal(body, "潮水回来了。");
assert.deepEqual(history, ["旧岸。"]);
console.log(
  "PASS automatic second launch, chapter history and primary/copy equality",
  book,
  body,
  history,
);

// Keep the synthetic profile with its test bundle for inspection.
renameSync(root, join(cwd, "verified-profile"));
