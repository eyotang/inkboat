// Run the deterministic model probe in a native window. All input is synthetic.
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(resolve(root, ".tools/writer-native-"));
const home = resolve(dir, "home");
mkdirSync(home);
const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
config.id = "local.inkboat.writer.probe" + Date.now();
config.capabilities = {
  application: true,
  windows: true,
  network: { hosts: [] },
  fs: config.capabilities.fs,
};
writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
for (const entry of [
  "src",
  "assets",
  "vendor",
  "tests/nsh/WorkflowProbe.tsx",
  "tests/nsh/WorkflowRuntime.test.tsx",
])
  cpSync(resolve(root, entry), resolve(dir, entry), { recursive: true });
writeFileSync(resolve(dir, "App.tsx"), 'import "./tests/nsh/WorkflowProbe";\n');
console.log("Isolated native workflow tests", dir);
const result = spawnSync(
  resolve(root, ".tools/nsh/bin/nsh"),
  ["test", "--target", "macos", "-j", "1", "tests/nsh/WorkflowRuntime.test.tsx"],
  {
    cwd: dir,
    stdio: "inherit",
    env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
  },
);
process.exitCode = result.status ?? 1;
