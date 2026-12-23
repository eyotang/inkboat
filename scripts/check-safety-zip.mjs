import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { safetyName, publishSafety } from "../src/persistence/safetyZip.ts";
import { initial } from "../src/core/library.ts";
import {
  unpackFiles,
  exportArchive,
  importArchive,
} from "../src/exchange/archive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = execFileSync(
  "git",
  ["-C", referenceRoot, "show", rev + ":src/storage/full-backup.ts"],
  { encoding: "utf8" },
);
const slice = (start, end) => {
  const position = source.indexOf(start);
  const stop = source.indexOf(end, position + 1);
  assert.ok(position >= 0 && stop > position);
  return source.slice(position, stop).replaceAll("export ", "");
};
const context = {
  getInvoke:
    async () =>
    async (command, { zipPath }) => {
      assert.equal(command, "full_restore_open");
      const files = unpackFiles(saved.get(zipPath));
      return {
        session: "fixture",
        manifest: new TextDecoder().decode(files["manifest.json"]),
        entries: Object.keys(files).map((path) => ({ path })),
      };
    },
};
const saved = new Map();
const code = [
  source
    .match(/^export const FULL_BACKUP_(FORMAT|VERSION) = .+$/gm)
    .join("\n")
    .replaceAll("export ", ""),
  slice("const parseJson =", "\n//"),
  slice("export const buildFullBackupFileName", "\n//"),
  slice(
    "export async function openFullBackup",
    "export async function closeFullBackup",
  ),
].join("\n");
const original = vm.runInNewContext(
  stripTypeScriptTypes(code) + "\n;({buildFullBackupFileName,openFullBackup})",
  context,
);
for (let month = 0; month < 12; month++)
  for (let ms = 0; ms < 1000; ms++) {
    const date = new Date(
      2026,
      month,
      1 + month,
      month * 2,
      ms % 60,
      ms % 59,
      ms,
    );
    assert.equal(
      safetyName(date),
      original
        .buildFullBackupFileName(date)
        .replace(/^..全量备份/, "砚舟安全备份"),
    );
  }
console.log("PASS", rev, "12000 timestamps");
const data = initial();
data.books[0].name = "旧港";
data.books[0].chapters[0].body = "春水拍岸。";
const bytes = exportArchive(data, undefined, true, true);
const path = await publishSafety(
  {
    dataDir: "/tmp/fixture",
    ensureDirectory: async () => {},
    droppedSize: async () => {
      throw Object.assign(Error(), { code: "ENOENT" });
    },
    atomic: async (path, data) => saved.set(path, data),
    readBytes: async (path) => saved.get(path),
  },
  "归档",
  bytes,
);
const parsed = await original.openFullBackup(path);
assert.equal(parsed.manifest.counts.books, 1);
assert.equal(parsed.manifest.counts.chapters, 1);
assert.equal(parsed.promptCount, 0);
assert.equal(
  importArchive(saved.get(path), "isolated").data.books[0].chapters[0].body,
  "春水拍岸。",
);
console.log(
  "PASS original openFullBackup with fixture invoke, manifest v" +
    parsed.manifest.version +
    ", 1 book, 1 chapter and independent body readback",
);
