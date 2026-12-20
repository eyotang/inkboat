// Static imports, re-exports and literal dynamic imports in production TS.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
const rules = {
  core: [],
  persistence: ["core"],
  exchange: ["core", "vendor"],
  platform: ["persistence", "nsh", "fs", "process", "crypto"],
  services: ["core"],
  state: ["core", "persistence", "exchange", "nsh"],
  ui: ["nsh"],
  settings: ["state", "core", "ui", "nsh"],
  overlays: ["settings", "state", "core", "ui", "nsh"],
  workspace: ["overlays", "state", "core", "ui", "assets", "nsh"],
  entry: ["platform", "services", "state", "workspace", "nsh"],
};
const edges = new Map();
for (const file of [
  "App.tsx",
  ...readdirSync("src", { recursive: true })
    .filter((x) => /\.tsx?$/.test(x))
    .map((x) => join("src", x)),
]) {
  const code = readFileSync(file, "utf8"),
    layer = file === "App.tsx" ? "entry" : file.split("/")[1];
  assert(rules[layer], file);
  if (layer === "entry")
    assert(code.trim().split("\n").length <= 30, "Keep the entry point small");
  if (layer !== "platform")
    assert(!/\b(Storage|Picker|process)\b/.test(code), file + " accesses host");
  if (layer !== "services")
    assert(!/\bfetch\b/.test(code), file + " accesses network");
  // JSON examples embedded in a prompt can contain a "from": "..." property.
  const deps = [];
  for (const [, spec] of code.matchAll(
    /\b(?:from(?!["']\s*:)\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g,
  )) {
    const path = spec.startsWith(".") ? join(dirname(file), spec) : spec;
    const target = path.split("/")[path.startsWith("src/") ? 1 : 0];
    assert(
      target === layer || rules[layer].includes(target),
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
