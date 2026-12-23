import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import { parseBookText, bookDirectory } from "../src/core/bookTransfer.ts";
import { decodeBookBytes } from "../src/exchange/bookTransfer.ts";
import { appendChapters } from "../src/core/importChapters.ts";
import { book, chapter } from "../src/core/library.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const load = (name) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src/" + name + ".ts"],
    { encoding: "utf8" },
  );
const utils = load("storage/local-library-utils"),
  local = load("storage/local-library");
function part(src, a, b = "\n") {
  const i = src.indexOf(a),
    j = src.indexOf(b, i + 1);
  assert(i >= 0 && j > i);
  return src.slice(i, j);
}
const code = [
  load("storage/text-file"),
  part(load("utils/word-count"), "export const countWords"),
  part(utils, "const countTextWords"),
  part(utils, "export const LOCAL_USER_ID"),
  part(utils, "export const nextSortNo", "\n\n"),
  part(utils, "const txtVolumePattern", "export const buildLocalTxtExport"),
  part(
    local,
    "export const previewLocalChaptersImport",
    "export const exportLocalChaptersTxt",
  ),
].join("\n");
let db;
const api = vm.runInNewContext(
  stripTypeScriptTypes(code).replaceAll("export const ", "const ") +
    "\n;({parseLocalTxtBook,createLocalImportPreview,importLocalChaptersFromPreview})",
  {
    TextDecoder,
    getLocalLibraryStorage: () => db,
    getWritingStorage: () => db,
  },
);
let files = 0,
  chapters = 0,
  appends = 0;
const inputs = [
  Array.from({ length: 20 }, (_, v) =>
    [
      "第" + (v + 1) + "卷 远洋",
      ...Array.from(
        { length: 50 },
        (_, i) => "第" + (i + 1) + "章 夜航\n" + "潮".repeat(1000),
      ),
    ].join("\n"),
  ).join("\n"),
  "第一卷 " +
    "船".repeat(36) +
    "\n第一章\n河\n第二卷 " +
    "海".repeat(37) +
    "\n第二章\n桥",

  "书名：归来\n简介：回忆\n\n第一卷 海上\n第一章\n风。",
  "没有章节标题",
  "第一卷\r\n\r\n第二卷",
  "第一卷\n第一章\n\n第二章\n\n第三章",
  "开篇\n第一卷\n第1章\n结尾",
  "第1章\n风🌙\t雨\0",
  "第1章\n" + "海".repeat(180000) + "\n第2章\n港口",
];
for (const unit of ["章", "节", "回"])
  for (const num of ["1", "十", "两百零八", "一万零九", "2一", "零", "003"])
    for (const sep of ["", " ", "：", "、", "-", "."]) {
      inputs.push(
        [
          "",
          "第一卷 海上",
          "第" + num + unit + sep + "归来",
          "第1章 回指",
          "第三章正文，往事重演",
          "第一百零五节：归途",
          "第六百章 是谁？",
          "孤舟。",
          "第二卷",
          "第一章",
          "旧人",
          "第2章 " + "风".repeat(56),
          "第3章 " + "风".repeat(57),
          "第4章 归途",
          "第5章 终",
        ].join(["\n", "\r", "\r\n"][inputs.length % 3]),
      );
    }
async function compare(bytes) {
  const expected = await api.parseLocalTxtBook(new File([bytes], "归来.txt"));
  const preview = api.createLocalImportPreview("归来.txt", expected);
  const parsed = parseBookText(
    "归来.txt",
    decodeBookBytes(bytes, true),
    true,
    false,
  );
  const b = parsed.book;
  const flat = expected.volumes.flatMap((v) =>
    v.chapters.map((c) => [v.title, c.title, c.textContent]),
  );
  assert.deepEqual(
    b.chapters.map((c) => [c.volume, c.title, c.body]),
    JSON.parse(JSON.stringify(flat)),
  );
  assert.deepEqual(
    parsed.volumes.map((v) => [v.title, v.chapters.length]),
    JSON.parse(
      JSON.stringify(expected.volumes.map((v) => [v.title, v.chapters.length])),
    ),
  );
  assert.equal(b.name, expected.title);
  assert.equal(b.profile.intro, expected.intro);
  assert.deepEqual(
    parsed.volumes
      .flatMap((v) => v.chapters.map((c) => [c.title, c.words]))
      .slice(0, 12),
    JSON.parse(
      JSON.stringify(
        preview.chaptersPreview.map((c) => [c.title, c.wordCount]),
      ),
    ),
  );
  files++;
  chapters += flat.length;

  for (const blank of [true, false]) {
    const owner = book(1);
    if (!blank) {
      owner.volumeNames = ["第一卷 海上", "间奏", "第一卷"];
      owner.chapters = [
        { ...chapter(1), volume: "第一卷 海上", body: "旧文" },
        { ...chapter(1), body: "归来" },
      ];
    }
    let id = 0;
    const tree = bookDirectory(owner).map((v) => ({
      title: v.title,
      id: ++id,
      children: v.chapters.map((c) => ({
        id: ++id,
        title: c.title,
        wordCount: c.words,
        body: owner.chapters[c.index].body,
        sortNo: 11,
      })),
    }));
    const all = () => tree.flatMap((v) => v.children);
    const detail = () => ({
      id: 5,
      wordCount: all().reduce((n, c) => n + c.wordCount, 0),
    });
    db = {
      getLocalBookDetail: detail,
      getLocalBookTree: () => tree.map((v) => ({ ...v })),
      deleteLocalChapter: (ids) => {
        for (const v of tree)
          v.children = v.children.filter((c) => !ids.includes(c.id));
      },
      updateLocalVolume: (r) => {
        tree.find((v) => v.id === r.id).title = r.title;
      },
      createLocalVolume: (r) => {
        const v = { ...r, id: ++id, children: [] };
        tree.push(v);
        return v;
      },
      createLocalChapter: (r) => {
        const c = { ...r, id: ++id };
        tree.find((v) => v.id === c.volumeId).children.push(c);
        return c;
      },
      saveChapterLocal: (r) => {
        all().find((c) => c.id === r.chapterId).body = r.textContent;
      },
      updateLocalChapterContentMeta: (r) => {
        all().find((c) => c.id === r.chapterId).wordCount = r.wordCount;
      },
    };
    const ref = await api.importLocalChaptersFromPreview(5, expected);
    const result = appendChapters(
      owner,
      b,
      new Set(b.chapters.map((_, i) => i)),
    );
    assert.deepEqual(result, {
      addedVolumes: ref.addedVolumes,
      addedChapters: ref.addedChapters,
      addedWords: ref.addedWordCount,
      totalWords: ref.updatedBookWordCount,
    });
    assert.deepEqual(
      owner.volumeNames,
      tree.map((v) => v.title),
    );
    assert.deepEqual(
      owner.chapters.map((c) => [c.volume, c.title, c.body]),
      tree.flatMap((v) => v.children.map((c) => [v.title, c.title, c.body])),
    );
    appends++;
  }
}
for (const input of inputs) await compare(new TextEncoder().encode(input));
for (const bytes of [
  Buffer.from("Chapter 1\n北海", "utf16le"),
  Buffer.from("Chapter 1\n北海", "utf16le").swap16(),
  Buffer.from([181, 218, 210, 187, 213, 194, 10, 0x90, 0x30, 0x81, 0x30]),
  Buffer.from("\uFEFF第一章\n北海。", "utf16le"),
  Buffer.from("\uFEFF第一章\n北海。", "utf16le").swap16(),
  Buffer.from([181, 218, 210, 187, 213, 194, 10, 214, 208, 206, 196]),
])
  await compare(bytes);
console.log("the reference implementation", rev);
console.log(
  "PASS",
  files,
  "TXT inputs,",
  chapters,
  "chapters and first 12 preview counts",
);
console.log(
  "PASS",
  appends,
  "append comparisons with upstream storage calls in memory",
);
