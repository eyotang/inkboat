// Static imports, re-exports and literal dynamic imports in production TS.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
const rules = {
  core: [],
  persistence: ["core"],
  exchange: ["core", "vendor"],
  platform: ["core", "persistence", "vendor", "assets", "nsh", "fs", "process", "crypto"],
  services: ["core"],
  state: ["core", "persistence", "exchange", "nsh"],
  ui: ["nsh", "assets"],
  settings: ["state", "core", "ui", "nsh"],
  overlays: ["settings", "state", "core", "ui", "nsh"],
  workspace: ["overlays", "state", "core", "ui", "assets", "nsh"],
  entry: ["core", "platform", "services", "state", "workspace", "nsh"],
};
const edges = new Map();
for (const file of [
  "App.tsx",
  "macos/App.tsx",
  "packaging/App.tsx",
  ...readdirSync("src", { recursive: true })
    .filter((x) => /\.tsx?$/.test(x))
    .map((x) => join("src", x)),
]) {
  const code = readFileSync(file, "utf8"),
    layer = file.startsWith("src/") ? file.split("/")[1] : "entry";
  assert(rules[layer], file);
  if (layer === "entry")
    assert(code.trim().split("\n").length <= 30, "Keep the entry point small");
  if (layer !== "platform")
    assert(!/\b(Storage|Picker|process)\b/.test(code), file + " accesses host");
  if (layer !== "services")
    assert(!/\bfetch\b/.test(code), file + " accesses network");
  // Ignore quoted field names such as "from" in prompt examples and key lists.
  const deps = [];
  for (const [, spec] of code.matchAll(
    /(?<!["'])\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g,
  )) {
    // Both packaging scripts stage their App.tsx at the root alongside src/.
    const base = layer === "entry" && !file.startsWith("src/") ? "." : dirname(file);
    const path = spec.startsWith(".") ? join(base, spec) : spec;
    if (file === "macos/App.tsx" && spec === "inkboat-native") continue;
    if ((file === "macos/App.tsx" || file === "packaging/App.tsx") && ["inkboat-updater", "inkboat-voice"].includes(spec)) continue;
    const target = path.split("/")[path.startsWith("src/") ? 1 : 0];
    assert(
      target === layer || rules[layer].includes(target) ||
        (file === "src/core/wordLibrary.ts" && path === "vendor/wordLibraryPinyin.mjs"),
      file + " -> " + spec,
    );
    if (spec.startsWith(".")) {
      const resolved = [path, path + ".ts", path + ".tsx"].find((x) =>
        existsSync(x),
      );
      assert(resolved, file + " missing " + spec);
      if (target !== "assets" && target !== "vendor") deps.push(resolved);
    }
  }
  edges.set(file, deps);
}
const done = new Set();
function visit(file, stack = []) {
  if (done.has(file)) return;
  assert(!stack.includes(file), [...stack, file].join(" -> "));
  for (const dep of edges.get(file)) visit(dep, [...stack, file]);
  done.add(file);
}
for (const file of edges.keys()) visit(file);
console.log("PASS", done.size, "modules, layer rules and cycle checks");
