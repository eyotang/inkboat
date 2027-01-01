import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { digest, filenames, packages } from "../scripts/package-native.mjs";
import { bundledVersion } from "../src/core/release.ts";

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "inkboat-pkg-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("四平台六个独立包，缺包、摘要不符与标签不一致均拒绝", (t) => {
  const dir = temp(t);
  const names = Object.keys(packages).flatMap(filenames);
  assert.equal(new Set(names).size, 6);
  const verify = (tag) =>
    execFileSync(
      process.execPath,
      [
        "scripts/package-native.mjs",
        "--target",
        "all",
        "--verify",
        "--output",
        dir,
      ],
      {
        env: { ...process.env, GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: tag },
        stdio: "pipe",
      },
    );
  const tag = "v" + bundledVersion;
  assert.throws(() => verify(tag), /ENOENT/);
  for (const n of names) {
    assert.ok(n.startsWith("InkBoat-" + bundledVersion + "-"));
    const f = join(dir, n);
    writeFileSync(f, n);
    writeFileSync(f + ".sha256", digest(f));
  }
  verify(tag);
  assert.throws(() => verify("v0.0.0"), /Tag\/version mismatch/);
  writeFileSync(join(dir, names[3]), "changed");
  assert.throws(() => verify(tag), /Invalid checksum/);
});
test(
  "Omarchy 用户安装、升级及卸载保留额外文件，拒绝覆盖其他程序",
  { skip: process.platform === "win32" },
  (t) => {
    const cwd = temp(t),
      data = join(cwd, "user data"),
      dir = join(data, "inkboat"),
      file = join(dir, "inkboat");
    const run = (...args) =>
      execFileSync("sh", ["install.sh", ...args], {
        cwd,
        env: { ...process.env, XDG_DATA_HOME: data, PATH: cwd + ":" + process.env.PATH },
        stdio: "pipe",
      });
    copyFileSync("packaging/install.sh", join(cwd, "install.sh"));
    const ldd = join(cwd, "ldd");
    writeFileSync(ldd, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    mkdirSync(join(cwd, "nsh"));
    mkdirSync(join(cwd, "Licenses"));
    writeFileSync(join(cwd, "local.inkboat.nsh.png"), "icon");
    writeFileSync(join(cwd, "nsh/bundle.nshc"), "bundle");
    writeFileSync(join(cwd, "inkboat"), "first", { mode: 0o755 });
    run();
    const entry = join(data, "applications/local.inkboat.nsh.desktop");
    assert.ok(readFileSync(entry, "utf8").includes('Exec="' + file + '"'));
    const keep = join(dir, "keep");
    writeFileSync(keep, "private");
    writeFileSync(join(cwd, "inkboat"), "second");
    for (const failure of ["echo 'libasound.so.2 => not found'", "exit 1"]) {
      writeFileSync(ldd, "#!/bin/sh\n" + failure + "\n");
      assert.throws(() => run(), /未替换程序/);
      assert.equal(readFileSync(file, "utf8"), "first");
      assert.equal(readFileSync(keep, "utf8"), "private");
    }
    writeFileSync(ldd, "#!/bin/sh\nexit 0\n");
    run();
    assert.equal(readFileSync(file, "utf8"), "second");
    run("--uninstall");
    assert.ok(!existsSync(entry) && !existsSync(file));
    assert.equal(readFileSync(keep, "utf8"), "private");
    writeFileSync(file, "unmanaged");
    assert.throws(() => run(), /Unmanaged/);
    assert.throws(() => run("--uninstall"), /Unmanaged/);
    assert.equal(readFileSync(file, "utf8"), "unmanaged");
  },
);

test(
  "Linux 打包核对实际链接时的 PipeWire 配置，检查声明和失败编译均不作证明",
  { skip: process.platform === "win32" },
  (t) => {
    const dir = temp(t);
    function compile(name, strict, flags, compiler = "true") {
      const proof = join(dir, name);
      execFileSync("bash", [
        "scripts/verify-voice-rustc.sh", compiler,
        "--crate-name", "inkboat_voice", "--emit=dep-info,link",
        "--check-cfg", "cfg(inkboat_pw)", "--check-cfg", "cfg(inkboat_require_pw)",
        ...flags,
      ], {
        env: { ...process.env, CARGO_PKG_NAME: "inkboat-voice",
          INKBOAT_EXPECT_STRICT: strict, INKBOAT_VOICE_PROOF: proof },
        stdio: "pipe",
      });
      assert.ok(existsSync(proof));
    }
    const pw = ["--cfg", "inkboat_pw"];
    const both = [...pw, "--cfg", "inkboat_require_pw"];
    compile("ubuntu", "no", pw);
    compile("omarchy", "yes", both);
    assert.throws(() => compile("missing", "no", []), /Unexpected PipeWire/);
    assert.throws(() => compile("weak", "yes", pw), /Unexpected PipeWire/);
    assert.throws(() => compile("failed", "yes", both, "false"), /Command failed/);
    for (const name of ["missing", "weak", "failed"])
      assert.ok(!existsSync(join(dir, name)));
  },
);
