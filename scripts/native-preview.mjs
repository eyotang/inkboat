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
export function nativePreview({
  id,
  folder,
  names,
  host,
  scenario = host,
  support = [],
  sample,
  localWebPort,
  streamFiles = false,
  systemVoices = false,
  native = false,
}) {
  const out = resolve(root, ".tools", folder);
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(resolve(out, "instance-"));
  const home = resolve(dir, "home");
  try {
    const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
    config.id = "local.inkboat." + id + Date.now();
    config.capabilities = {
      application: true,
      audio: config.capabilities.audio,
      windows: true,
      network: { hosts: [] },
      ...(localWebPort ? { webview: { hosts: ["127.0.0.1"] } } : {}),
      fs: config.capabilities.fs,
      ...(systemVoices ? { process: { execute: ["/usr/bin/say"] } } : {}),
      ...(streamFiles ? { process: { execute: ["/usr/bin/base64"] } } : {}),
    };
    if (native) {
      config.dependencies = {
        "inkboat-native": { path: "ext/inkboat-native" },
      };
      cpSync(resolve(root, "ext"), resolve(dir, "ext"), {
        recursive: true,
        filter: (p) => !p.endsWith("/target"),
      });
    }
    mkdirSync(home);
    writeFileSync(resolve(dir, "nsh.json"), JSON.stringify(config));
    for (const item of ["src", "assets", "vendor"]) {
      cpSync(resolve(root, item), resolve(dir, item), { recursive: true });
    }
    const template = readFileSync(
      resolve(root, "tests/" + host + "Host.fixture"),
      "utf8",
    );
    writeFileSync(
      resolve(dir, "App.tsx"),
      sample
        ? template.replace(
            "SAMPLE_IMAGE",
            readFileSync(resolve(root, sample)).toString("base64"),
          )
        : localWebPort
          ? template.replace("LOCAL_WEB_PORT", String(localWebPort))
          : template,
    );
    mkdirSync(resolve(dir, "tests"));
    for (const file of support)
      cpSync(resolve(root, "tests", file), resolve(dir, "tests", file));
    const entry = scenario + "Preview.test.tsx";
    cpSync(
      resolve(root, "tests/" + scenario + "Preview.fixture"),
      resolve(dir, entry),
    );
    const result = spawnSync(
      resolve(root, ".tools/nsh/bin/nsh"),
      ["test", "--target", "macos", entry],
      {
        cwd: dir,
        stdio: "inherit",
        env: {
          ...process.env,
          HOME: home,
          CFFIXED_USER_HOME: home,
          ...(native
            ? {
                CARGO_HOME: resolve(process.env.HOME, ".cargo"),
                RUSTUP_HOME: resolve(process.env.HOME, ".rustup"),
                CARGO_NET_OFFLINE: "true",
              }
            : {}),
        },
      },
    );
    if (result.status !== 0)
      throw result.error ?? Error("NSH " + id + " preview failed");
    // Publish only after the entire set is present and normalized to points.
    const files = names.map((name) => name + ".png");
    for (const file of files) {
      const scaled = spawnSync("sips", [
        "-Z",
        "1512",
        resolve(dir, file),
        "--out",
        resolve(dir, "scaled-" + file),
      ]);
      if (scaled.status !== 0)
        throw scaled.error ?? Error("Could not resize " + file);
    }
    for (const file of files)
      cpSync(resolve(dir, "scaled-" + file), resolve(out, file));
    console.log(id + " previews", out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
