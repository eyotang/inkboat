// Stages a fresh, offline NSH app for the ordinary editor. No installed
// library, preferences, model service, or window state is inherited.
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
const out = resolve(root, ".tools/writing-panels-preview");
const names = [
  "outline",
  "setting",
  "character",
  "words",
  "picker",
  "preview",
  "stories",
  "timeline",
  "miaobi",
  "inspiration",
];
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(resolve(out, "instance-"));
const home = resolve(dir, "home");
try {
  const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
  config.id = "local.inkboat.writingpanels" + Date.now();
  config.capabilities = {
    application: true,
    windows: true,
    network: { hosts: [] },
    fs: config.capabilities.fs,
  };
  mkdirSync(home);
  writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
  for (const item of ["src", "assets", "vendor", "App.tsx"]) {
    cpSync(resolve(root, item), resolve(dir, item), { recursive: true });
  }
  const entry = "WritingPanelsPreview.test.tsx";
  cpSync(
    resolve(root, "tests/WritingPanelsPreview.fixture"),
    resolve(dir, entry),
  );
  const result = spawnSync(
    resolve(root, ".tools/nsh/bin/nsh"),
    ["test", "--target", "macos", entry],
    {
      cwd: dir,
      stdio: "inherit",
      env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
    },
  );
  if (result.status !== 0)
    throw result.error ?? Error("NSH writing panel preview failed");
  // Publish only after the entire set is present and normalized to points.
  const files = names.flatMap((name) => [
    "writing-" + name + ".png",
    "blank-" + name + ".png",
  ]);
  for (const file of files) {
    const scaled = spawnSync("sips", [
      "-Z",
      "1440",
      resolve(dir, file),
      "--out",
      resolve(dir, "scaled-" + file),
    ]);
    if (scaled.status !== 0)
      throw scaled.error ?? Error("Could not resize " + file);
  }
  for (const file of files)
    cpSync(resolve(dir, "scaled-" + file), resolve(out, file));
  console.log("Writing panel previews", out);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
