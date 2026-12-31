import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { bundledVersion as version } from "../src/core/release.ts";

const root = resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(join(root, "nsh.json")));
const app = config.name;
const id = config.id;
const prefix = "InkBoat-" + version + "-";
const host = { darwin: "macos", win32: "windows", linux: "ubuntu" }[
  process.platform
];
export const packages = {
  macos: ["macos-arm64.dmg", "macos-arm64.zip"],
  windows: ["windows-x64-setup.exe", "windows-x64-portable.zip"],
  ubuntu: ["ubuntu-amd64.deb"],
  omarchy: ["omarchy-x64.tar.gz"],
};
export function filenames(target) {
  if (!Object.hasOwn(packages, target))
    throw Error("Unknown platform: " + target);
  return packages[target].map((x) => prefix + x);
}
export function digest(file) {
  return (
    createHash("sha256").update(readFileSync(file)).digest("hex") +
    "  " +
    basename(file) +
    "\n"
  );
}
function run(cmd, args, cwd = root) {
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}
function licenses(dir) {
  const dest = join(dir, "Licenses");
  mkdirSync(dest, { recursive: true });
  for (const file of [
    "LICENSE",
    ...readdirSync(join(root, "vendor"))
      .filter((n) => /-(OFL|LICENSE)$/.test(n))
      .map((n) => "vendor/" + n),
  ])
    copyFileSync(join(root, file), join(dest, basename(file)));
  copyFileSync(
    join(root, "assets/typing/README.md"),
    join(dest, "typing-sources.md"),
  );
}
function desktop(tmp, windows) {
  const stage = join(tmp, "project"),
    out = join(tmp, "out");
  mkdirSync(stage);
  for (const f of ["src", "assets", "vendor"])
    cpSync(join(root, f), join(stage, f), { recursive: true });
  const entry = readFileSync(join(root, "packaging/App.tsx"), "utf8");
  if (windows) {
    // Import the license files as NSH assets before both the ZIP and Inno steps.
    licenses(stage);
    const files = readdirSync(join(stage, "Licenses"));
    const imports = files.map(
      (name, i) => `import notice${i} from "./Licenses/${name}?url";`,
    );
    const urls = files.map((_, i) => "notice" + i);
    writeFileSync(
      join(stage, "App.tsx"),
      imports.join("\n") +
        "\n" +
        `export const notices=[${urls.join(",")}];\n` +
        entry,
    );
  } else writeFileSync(join(stage, "App.tsx"), entry);
  const target = windows ? "windows" : "linux";
  const manifest = structuredClone(config);
  manifest.version = version;
  manifest.dependencies = {};
  for (const name of ["inkboat-updater", "inkboat-voice"]) {
    const path = "ext/" + name;
    cpSync(join(root, path), join(stage, path), {
      recursive: true, filter: file => basename(file) !== "target",
    });
    manifest.dependencies[name] = { path };
  }
  manifest.icon = { [target]: config.icon.macos };
  if (windows) delete manifest.capabilities.process;
  else manifest.capabilities.process.execute = [
    "/usr/bin/sqlite3", "/usr/bin/gst-inspect-1.0", "/usr/bin/pdfinfo", "/usr/bin/pdftotext", "/usr/bin/pdftoppm",
    "/usr/bin/tesseract", "/usr/bin/antiword",
  ];
  writeFileSync(join(stage, "nsh.json"), JSON.stringify(manifest));
  run("nsh", ["package", "--target", target, "--out", out], stage);
  const dir = join(out, app);
  const info = JSON.parse(readFileSync(join(dir, "nsh/app.json")));
  if (
    info.name !== app ||
    info.version !== version ||
    info.id !== id ||
    !statSync(join(dir, "nsh/bundle.nshc")).size
  )
    throw Error("Unexpected application metadata");
  if (windows) {
    for (const file of readdirSync(join(stage, "Licenses"))) {
      if (
        !readFileSync(join(stage, "Licenses", file)).equals(
          readFileSync(join(dir, "nsh/assets/Licenses", file)),
        )
      )
        throw Error("License mismatch: " + file);
    }
    const exe = readFileSync(join(dir, app + ".exe"));
    if (
      exe.toString("ascii", 0, 2) !== "MZ" ||
      exe.readUInt16LE(exe.readUInt32LE(60) + 4) !== 0x8664
    )
      throw Error("Expected x64 PE");
    return [join(out, app + "-setup.exe"), join(out, app + ".zip")];
  }
  const exe = readFileSync(join(dir, "App"));
  if (exe.toString("hex", 0, 4) !== "7f454c46" || exe.readUInt16LE(18) !== 62)
    throw Error("Expected x86_64 ELF");
  renameSync(join(dir, "App"), join(dir, "inkboat"));
  licenses(dir);
  return dir;
}
function linux(tmp, dir, target) {
  const png = id + ".png";
  if (target === "omarchy") {
    const name = prefix + "omarchy-x64";
    const dest = join(tmp, name);
    mkdirSync(dest);
    for (const file of ["inkboat", "nsh", png, "Licenses"])
      cpSync(join(dir, file), join(dest, file), { recursive: true });
    copyFileSync(join(root, "packaging/install.sh"), join(dest, "install.sh"));
    const tar = dest + ".tar.gz";
    run("tar", ["-czf", tar, "-C", tmp, name]);
    return [tar];
  }
  const pkg = join(tmp, "deb");
  function into(path) {
    const d = join(pkg, path);
    mkdirSync(dirname(d), { recursive: true });
    return d;
  }
  for (const f of ["inkboat", "nsh", "Licenses"])
    cpSync(join(dir, f), into("usr/lib/inkboat/" + f), { recursive: true });
  symlinkSync("../lib/inkboat/inkboat", into("usr/bin/inkboat"));
  copyFileSync(
    join(dir, png),
    into("usr/share/icons/hicolor/256x256/apps/" + png),
  );
  writeFileSync(
    into("usr/share/applications/" + id + ".desktop"),
    "[Desktop Entry]\nType=Application\nName=砚舟\nExec=inkboat\nIcon=" +
      id +
      "\nTerminal=false\nCategories=Office;WordProcessor;\n",
  );
  writeFileSync(
    into("DEBIAN/control"),
    `Package: inkboat
Version: ${version}
Architecture: amd64
Section: editors
Priority: optional
Maintainer: InkBoat <eyotang@users.noreply.github.com>
Pre-Depends: libasound2t64
Depends: libgtk-4-1 (>= 4.14), libwebkitgtk-6.0-4, libglib2.0-0t64, sqlite3
Recommends: libpipewire-0.3-0t64, libgstreamer-plugins-base1.0-0, gstreamer1.0-tools, gstreamer1.0-plugins-base, gstreamer1.0-plugins-good, poppler-utils, tesseract-ocr, tesseract-ocr-chi-sim, tesseract-ocr-eng, antiword
Description: 砚舟 — desktop writing workspace
`,
  );
  const deb = join(tmp, "inkboat.deb");
  run("dpkg-deb", ["--build", "--root-owner-group", pkg, deb]);
  run("dpkg-deb", ["--info", deb]);
  return [deb];
}
function mac(tmp) {
  const build = join(tmp, "mac");
  run("bash", ["scripts/package-macos.sh", build]);
  const stage = join(tmp, "volume"),
    image = join(tmp, app + ".dmg");
  mkdirSync(stage);
  run("ditto", [join(build, "InkBoat.app"), join(stage, "InkBoat.app")]);
  symlinkSync("/Applications", join(stage, "Applications"));
  run("hdiutil", [
    "create",
    "-volname",
    app,
    "-srcfolder",
    stage,
    "-format",
    "UDZO",
    image,
  ]);
  run("hdiutil", ["verify", image]);
  return [image, join(build, "InkBoat.zip")];
}
export function main(args = process.argv.slice(2)) {
  const {
    values: { target = host, output = "release-assets", verify, plan },
  } = parseArgs({
    args,
    options: {
      target: { type: "string" },
      output: { type: "string" },
      verify: { type: "boolean" },
      plan: { type: "boolean" },
    },
  });
  const targets = target === "all" ? Object.keys(packages) : [target];
  const names = targets.flatMap(filenames);
  if (
    process.env.GITHUB_REF_TYPE === "tag" &&
    process.env.GITHUB_REF_NAME !== "v" + version
  )
    throw Error("Tag/version mismatch");
  if (plan) return console.log(names.join("\n"));
  const out = resolve(output);
  if (verify) {
    for (const name of names) {
      const file = join(out, name);
      if (
        !statSync(file).size ||
        readFileSync(file + ".sha256", "utf8") !== digest(file)
      )
        throw Error("Invalid checksum: " + name);
      console.log("OK " + name);
    }
    return;
  }
  if (
    (target === "omarchy" ? "ubuntu" : target) !== host ||
    process.arch !== (host === "macos" ? "arm64" : "x64")
  )
    throw Error("Build on the matching OS and architecture");
  if (
    execFileSync("nsh", ["--version"], { encoding: "utf8" })
      .trim()
      .split(" ")[1] !== "0.10.1"
  )
    throw Error("Expected nsh 0.10.1");
  mkdirSync(out, { recursive: true });
  for (const name of names)
    for (const suffix of ["", ".sha256"])
      if (existsSync(join(out, name + suffix)))
        throw Error("Use a fresh --output directory: " + name);
  const tmp = mkdtempSync(join(out, ".stage-"));
  try {
    const files =
      target === "macos"
        ? mac(tmp)
        : target === "windows"
          ? desktop(tmp, true)
          : linux(tmp, desktop(tmp, false), target);
    for (const f of files)
      if (!statSync(f).size) throw Error("Missing artifact " + f);
    files.forEach((file, i) => {
      const dest = join(out, names[i]);
      renameSync(file, dest);
      writeFileSync(dest + ".sha256", digest(dest));
      console.log(dest);
    });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main();
