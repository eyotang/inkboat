// Three separate macOS launches share only this disposable offline profile.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(resolve(root, ".tools/prompt-sync-native-"));
const home = resolve(dir, "home");
try {
  mkdirSync(home);
  const profile = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
  const id = "local.inkboat.promptsync" + Date.now();
  const capabilities = {
    application: true,
    windows: true,
    audio: true,
    network: { hosts: [] },
    fs: profile.capabilities.fs,
  };
  writeFileSync(
    resolve(dir, "nsh.json"),
    JSON.stringify({ id, name: "砚舟 · 提示词离线校验", capabilities }),
  );
  for (const item of ["src", "vendor", "assets"])
    cpSync(resolve(root, item), resolve(dir, item), { recursive: true });
  const template = readFileSync(
    resolve(root, "tests/PromptSyncHost.fixture"),
    "utf8",
  );
  for (let phase = 0; phase < 3; phase++) {
    writeFileSync(
      resolve(dir, "App.tsx"),
      template
        .replace("TEST_HOME", JSON.stringify(home))
        .replace("TEST_PHASE", String(phase)),
    );
    const run = spawnSync(
      resolve(root, ".tools/nsh/bin/nsh"),
      ["run", "--target", "macos", "--background"],
      {
        cwd: dir,
        env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
        encoding: "utf8",
        timeout: 30000,
      },
    );
    const log = run.stdout + run.stderr;
    const pass = log.match(
      new RegExp("PASS prompt sync " + phase + " [^\\n]*"),
    );
    if (run.status !== 0 || !pass) {
      console.error(log);
      throw run.error ?? Error("macOS prompt phase " + phase + " failed");
    }
    console.log(pass[0]);
  }
  console.log(
    "PASS macOS prompt workspace, 3 isolated launches. No network hosts enabled.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
