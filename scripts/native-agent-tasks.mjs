// Run the NSH Agent task controls against a synthetic local library, without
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
const out = resolve(root, ".tools/tasks-preview");
const names = ["plan", "review", "narrow", "complete", "cover", "applied"];
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(resolve(out, "instance-")),
  home = resolve(dir, "home");
try {
  const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
  config.id = "local.inkboat.agenttasks" + Date.now();
  config.capabilities = {
    application: true,
    windows: true,
    network: { hosts: [] },
    fs: config.capabilities.fs,
  };
  mkdirSync(home);
  writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
  for (const item of ["src", "assets", "vendor"]) {
    cpSync(resolve(root, item), resolve(dir, item), { recursive: true });
  }
  // Exercise the same app and tool transport without granting outbound
  // access. Only the synthetic model replies and the image source are fixed.
  const host = readFileSync(
    resolve(root, "tests/AgentTaskHost.fixture"),
    "utf8",
  ).replace(
    "SAMPLE_IMAGE",
    readFileSync(resolve(root, "assets/desk/ink.jpg")).toString("base64"),
  );
  const start = readFileSync(resolve(root, "src/entry/start.tsx"), "utf8")
    .replaceAll('"../', '"./src/')
    .replace("pi ? { ...desktop, pi } : desktop,", "probeDisk,")
    .replace(
      "...networkServices(),",
      `...networkServices(),
      toolChat:(model,text,steps,signal)=>toolChat(model,text,steps,signal,simulate),
      cover:sampleCover,`,
    );
  writeFileSync(resolve(dir, "App.tsx"), host + "\n" + start + "\nstart();\n");
  const entry = "AgentTaskPreview.test.tsx";
  cpSync(resolve(root, "tests/AgentTaskPreview.fixture"), resolve(dir, entry));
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
    throw result.error ?? Error("NSH Agent tasks preview failed");
  // Normalize Retina and non-Retina screenshots to points after every test
  // succeeded. A failed test leaves all previous reference images intact.
  for (const name of names) {
    const file = "tasks-" + name + ".png";
    const scaled = spawnSync("sips", [
      "-Z",
      name === "narrow" ? "800" : "1216",
      resolve(dir, file),
      "--out",
      resolve(dir, "scaled-" + file),
    ]);
    if (scaled.status !== 0)
      throw scaled.error ?? Error("Could not resize " + file);
  }
  for (const name of names) {
    const file = "tasks-" + name + ".png";
    cpSync(resolve(dir, "scaled-" + file), resolve(out, file));
  }
  console.log("Agent task previews", out);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
