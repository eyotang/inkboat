import { referenceRoot } from "./reference-root.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const ref = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", ref + ":src/" + file + ".ts"],
    { encoding: "utf8" },
  );
const utils = source("storage/local-library-utils"),
  reader = source("storage/local-library"),
  count = source("utils/word-count");
const part = (s, a, b) => {
  const i = s.indexOf(a),
    j = s.indexOf(b, i + 1);
  assert(i >= 0 && j > i);
  return s.slice(i, j);
};
const code = [
  part(count, "export const countWords", "\n"),
  part(utils, "const countTextWords", "\n"),
  part(utils, "export const nowIso", "\n"),
  part(utils, "export const LOCAL_USER_ID", "\n"),
  part(
    utils,
    "export const createLocalImportPreview",
    "export const buildLocalTxtExport",
  ),
  part(reader, "const wordCountOf", "export const exportLocalBook"),
].join("\n");
const raw = readFileSync(process.argv[2], "utf8");
const bundle = JSON.parse(raw);
assert.equal(bundle.book.title, "QA-IdentityBF-唯一");
assert(!bundle.reference);
const writes = [];
let id = 100;
const fake = {
  createLocalBook: async (row) => ({ ...row, id: ++id }),
  getLocalBookTree: async () => [],
  createLocalVolume: async (row) => ({ ...row, id: ++id }),
  createLocalChapter: async (row) => ({ ...row, id: ++id }),
  saveChapterLocal: async (row) => writes.push(row),
  updateLocalChapterContentMeta: async () => {},
  updateLocalBook: async () => {},
};
const api = Function(
  "getLocalLibraryStorage",
  "getWritingStorage",
  stripTypeScriptTypes(code).replaceAll("export const ", "const ") +
    ";return {previewLocalBookImport,importLocalBookFromPreview}",
)(
  () => fake,
  () => fake,
);
console.log(
  "SOURCE",
  ref,
  "synthetic package sha256",
  createHash("sha256").update(raw).digest("hex"),
);
for (let i = 0; i < 2; i++) {
  const preview = await api.previewLocalBookImport({
    name: "qa.json",
    text: async () => raw,
  });
  const result = await api.importLocalBookFromPreview(preview);
  const draft = writes.at(-1);
  assert.equal(result.chapterCount, 1);
  assert.equal(draft.bookId, String(result.bookId));
  assert.equal(draft.textContent, bundle.chapters[0].textContent);
  assert.equal(draft.contentJson, null);
  console.log(
    "READ",
    result.bookId,
    draft.chapterId,
    draft.title,
    draft.textContent,
    "contentJson",
    draft.contentJson,
  );
}
assert.notEqual(writes[0].bookId, writes[1].bookId);
assert.notEqual(writes[0].chapterId, writes[1].chapterId);
console.log(
  "PASS original source JSON preview and import, in-memory storage only, no installed app or original database",
);
