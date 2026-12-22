// Run the NSH workflow panel against a synthetic local library, without
// inheriting the installed app's storage, window state or network grants.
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
const out = resolve(root, ".tools/workflow-preview");
const names = [
  "wide",
  "rules",
  "work",
  "outline",
  "review",
  "polish",
  "narrow",
];
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(resolve(out, "instance-")),
  home = resolve(dir, "home");
try {
  const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
  config.id = "local.inkboat.workflowpreview" + Date.now();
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
  const entry = "WorkflowPreview.test.tsx";
  cpSync(resolve(root, "tests/WorkflowPreview.fixture"), resolve(dir, entry));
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
    throw result.error ?? Error("NSH workflow preview failed");
  // Normalize Retina and non-Retina screenshots to points after every test
  // succeeded. A failed test leaves all previous reference images intact.
  for (const name of names) {
    const file = "workflow-" + name + ".png";
    const scaled = spawnSync("sips", [
      "-Z",
      name === "narrow" ? "732" : "1216",
      resolve(dir, file),
      "--out",
      resolve(dir, "scaled-" + file),
    ]);
    if (scaled.status !== 0)
      throw scaled.error ?? Error("Could not resize " + file);
  }
  for (const name of names) {
    const file = "workflow-" + name + ".png";
    cpSync(resolve(dir, "scaled-" + file), resolve(out, file));
  }
  console.log("Workflow previews", out);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
