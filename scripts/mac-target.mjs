// Build a separate NSH root. Standalone NSH packages can only embed assets
// inside the build directory. The portable test host stays Rust-free.
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  cpSync,
  existsSync,
  lstatSync,
} from "node:fs";
import { bundledVersion } from "../src/core/release.ts";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = resolve(root, ".tools/inkboat-macos");
mkdirSync(dir, { recursive: true });
if (lstatSync(dir).isSymbolicLink()) throw Error("Unexpected build root link");
for (const name of [
  "assets",
  "vendor",
  "src",
  "ext",
  "tsconfig.json",
  "App.tsx",
  "PiNative.test.tsx",
]) {
  const dest = join(dir, name);
  if (existsSync(dest) && lstatSync(dest).isSymbolicLink())
    throw Error("Unexpected link in build directory");
  // Refresh generated copies so removed UI assets cannot ship in later builds.
  if (["assets", "vendor", "src"].includes(name))
    rmSync(dest, { recursive: true, force: true });
  const source = name === "PiNative.test.tsx" ? "tests/PiNative.fixture"
    : name === "App.tsx" ? "macos/App.tsx" : name;
  cpSync(join(root, source), dest, {
    recursive: true,
    filter: (path, output) => {
      if (path.endsWith("/target")) return false;
      // Keep cargo's input timestamps on incremental builds.
      if (name === "ext" && existsSync(output) && lstatSync(path).isFile())
        return !readFileSync(path).equals(readFileSync(output));
      return true;
    },
  });
}
const manifest = JSON.parse(readFileSync(join(root, "nsh.json"), "utf8"));
manifest.localizedNames = {
  "zh-Hans": manifest.name,
  "zh-Hant": manifest.name,
  en: "InkBoat",
};
manifest.name = "InkBoat";
manifest.version = bundledVersion;
manifest.dependencies = {
  "inkboat-native": { path: "ext/inkboat-native" },
  "inkboat-updater": { path: "ext/inkboat-updater" },
  "inkboat-voice": { path: "ext/inkboat-voice" },
};
writeFileSync(join(dir, "nsh.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(dir);
