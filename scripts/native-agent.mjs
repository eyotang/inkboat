// Synthetic, offline App tests with a fresh application identity and HOME.
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
  symlinkSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(resolve(root, ".tools/agent-native-"));
const home = resolve(dir, "home");
mkdirSync(home);

const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
config.id = "local.inkboat.agent.preview" + Date.now();
config.capabilities = {
  application: true,
  windows: true,
  network: { hosts: [] },
  fs: config.capabilities.fs,
};
writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
const attachments = process.argv.includes("--attachments");
const fixture = attachments
  ? "AttachmentPreview"
  : process.argv.includes("--research")
    ? "Research"
    : "Review";
const copy = fixture !== "Review";
for (const name of ["src", "assets", "vendor"]) {
  if (copy)
    cpSync(resolve(root, name), resolve(dir, name), { recursive: true });
  else symlinkSync(resolve(root, name), resolve(dir, name));
}
if (attachments)
  writeFileSync(
    resolve(dir, "App.tsx"),
    readFileSync(resolve(root, "tests/AttachmentHost.fixture")),
  );
else if (fixture === "Research") {
  const start = readFileSync(resolve(root, "src/entry/start.tsx"), "utf8")
    .replaceAll('"../', '"./src/')
    .replace(
      "...networkServices(),",
      `...networkServices(),
        toolChat:(model,text,steps,signal)=>toolChat(model,text,steps,signal,simulate),
        runLocal:(model,idea,task)=>runLocal(model,idea,task,simulate),`,
    );
  const host = readFileSync(
    resolve(root, "tests/ResearchHost.fixture"),
    "utf8",
  );
  writeFileSync(resolve(dir, "App.tsx"), host + "\n" + start + "\nstart();\n");
} else symlinkSync(resolve(root, "App.tsx"), resolve(dir, "App.tsx"));
const entry = fixture + ".test.tsx";
writeFileSync(
  resolve(dir, entry),
  readFileSync(resolve(root, "tests/" + fixture + ".fixture")),
);
console.log("Preview", dir);
const result = spawnSync(
  resolve(root, ".tools/nsh/bin/nsh"),
  ["test", "--target", "macos", entry],
  {
    cwd: dir,
    stdio: "inherit",
    env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
  },
);
process.exitCode = result.status ?? 1;
