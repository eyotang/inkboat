import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { execFileSync } from "node:child_process";
import { portableBook, summary } from "../tests/portableBook.ts";
import { parseBookJson, exportBookJson } from "../src/exchange/bookTransfer.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const load = (name) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src/" + name + ".ts"],
    { encoding: "utf8" },
  );
const u = load("storage/local-library-utils"),
  l = load("storage/local-library"),
  r = load("storage/local-reference-transfer"),
  s = load("storage/local-reference-store");
function part(src, a, b = "\n") {
  const i = src.indexOf(a),
    j = b ? src.indexOf(b, i + 1) : src.length;
  assert(i >= 0 && j > i);
  return src.slice(i, j);
}
const code = [
  part(load("utils/word-count"), "export const countWords"),
  part(u, "export const LOCAL_USER_ID"),
  part(u, "export const nowIso"),
  part(u, "const countTextWords"),
  part(
    u,
    "export const createLocalImportPreview",
    "export const buildLocalTxtExport",
  ),
  part(u, "export const buildLocalExportPayload", null),
  part(s, "const emptyDoc", "const openDb"),
  part(s, "export const bookKey"),
  part(r, "export const exportLocalBookReference", null),
  part(l, "const safeFilename", "export const previewLocalChaptersImport"),
].join("\n");
let sequence = 0,
  exported;
const next = () => --sequence;
const db = new Map(),
  docs = new Map(),
  drafts = new Map();
const library = {
  createLocalBook: (row) => {
    const id = next(),
      book = { ...row, id };
    db.set(id, { book, tree: [] });
    return book;
  },
  getLocalBookDetail: (id) => db.get(+id).book,
  getLocalBookTree: (id) => db.get(+id).tree,
  createLocalVolume: (row) => {
    const volume = { ...row, id: next(), children: [] };
    db.get(+row.bookId).tree.push(volume);
    return volume;
  },
  createLocalChapter: (row) => {
    const c = { ...row, id: next() };
    db.get(+row.bookId)
      .tree.find((v) => v.id === +c.volumeId)
      .children.push(c);
    return c;
  },
  saveChapterLocal: (row) => drafts.set(row.chapterId, row),
  getChapterByIdentity: (user, book, id) => drafts.get(id),
  updateLocalChapterContentMeta: () => {},
  updateLocalBook: () => {},
};
const api = vm.runInNewContext(
  stripTypeScriptTypes(code).replaceAll("export const ", "const ") +
    "\n;({previewLocalBookImport,importLocalBookFromPreview,exportLocalBook,emptyDoc})",
  {
    Blob,
    getLocalLibraryStorage: () => library,
    getWritingStorage: () => library,
    nextLocalId: next,
    ok: (v) => v,
    mutateDoc: (id, f) => {
      const doc = api.emptyDoc(String(id));
      docs.set(id, doc);
      return f(doc);
    },
    readDoc: (id) => docs.get(id),
    saveBlobFile: async (blob) => {
      exported = await blob.text();
    },
  },
);
const tested = new Set();
async function verify(text) {
  const preview = await api.previewLocalBookImport(
    new File([text], "归航.json"),
  );
  assert.equal(
    preview.warnings[0],
    "备份含参考数据（" + summary + "），将一并导入写作台参考面板",
  );
  const added = await api.importLocalBookFromPreview(preview);
  assert.equal(added.warnings.at(-1), "参考数据已导入（" + summary + "）");
  await api.exportLocalBook(added.bookId, "json");
  const data = JSON.parse(exported);
  const r = data.reference;
  const [a, b] = ["第一章 离港", "第二章 灯火"].map((t) =>
    String(data.chapters.find((c) => c.title === t).id),
  );
  const [x, y] = r.characters.map((c) => String(c.id));
  const [i, j] = r.storylineNodes.map((c) => String(c.id));
  const [e, f] = r.timelineEvents.map((c) => String(c.id));
  const [m, n] = r.storylines.map((c) => String(c.id));
  assert.equal(r.outlineNodes[1].parentId, String(r.outlineNodes[0].id));
  assert.equal(r.characters[0].groupId, String(r.characterGroups[0].id));
  assert.equal(r.worldSettings[0].groupId, String(r.worldSettingGroups[0].id));
  assert.deepEqual(r.worldSettings[0].relatedChapterIds, [a, b]);
  assert.equal(r.characterRelations[0].fromId, +x);
  assert.equal(r.characterRelations[0].toId, +y);
  assert.equal(r.characterCanvasPositions[x].x, 84);
  assert.equal(r.characterCanvasPositions[y].y, 210);
  assert.equal(r.commonWords[0].text, "雾笛");
  assert.equal(r.commonWords[0].bookId, undefined);
  assert.equal(r.commonWords[0].note, "港口");
  assert.equal(data.volumes[0].summary, "渡口");
  assert.equal(data.chapters.find((c) => String(c.id) === b).summary, "相遇");
  assert.deepEqual(r.storylines[0].payload, { id: 1, chapterId: "draft" });
  assert.deepEqual(r.storylineNodes[0].chapterIds, [a]);
  assert.deepEqual(r.storylineNodes[1].chapterIds, [b]);
  assert.deepEqual(r.storylineNodes[0].characterIds, [x]);
  assert.deepEqual(r.storylineNodes[0].settingIds, [
    String(r.worldSettings[0].id),
  ]);
  console.log(
    "book",
    added.bookId,
    "chapters",
    a,
    b,
    "characters",
    x,
    y,
    "events",
    e,
    f,
    "storylines",
    m,
    n,
    "nodes",
    i,
    j,
  );
  assert.equal(r.storylines[0].firstChapterId, a);
  assert.equal(r.storylines[0].revealChapterId, b);
  assert.deepEqual(r.storylines[0].keyCharacterIds, [y]);
  assert.equal(r.storylineRelations[0].fromStorylineId, m);
  assert.equal(r.storylineRelations[0].toStorylineId, n);
  assert.equal(r.timelineEvents[0].storylineId, m);
  assert.deepEqual(r.timelineEvents[0].characterIds, [x]);
  assert.deepEqual(r.timelineEvents[0].settingIds, [
    String(r.worldSettings[0].id),
  ]);
  assert.deepEqual(r.timelineEvents[0].relatedEventIds, [f]);
  assert.equal(r.timelineEvents[0].chapterId, a);
  assert.equal(r.storylineNodes[0].storylineId, m);
  assert.equal(r.storylineNodes[1].storylineId, n);
  assert.deepEqual(r.storylineNodes[0].successorNodeIds, [j]);
  assert.deepEqual(r.storylineNodes[1].predecessorNodeIds, [i]);
  assert.equal(r.storylineNodeRelations[0].fromNodeId, i);
  assert.equal(r.storylineNodeRelations[0].toNodeId, j);
  assert.equal(r.plotBindings[0].storylineNodeId, j);
  assert.equal(r.plotBindings[0].timelineEventId, f);
  assert.equal(r.plotBindings[0].chapterId, b);
  assert.equal(
    data.chapters.find((c) => String(c.id) === b).textContent.slice(0, 2),
    r.plotBindings[0].anchorText,
  );
  for (const id of [a, b, x, y, i, j, e, f, m, n]) {
    assert(!tested.has(id));
    tested.add(id);
  }
  const again = parseBookJson(exported);
  assert.equal(again.referenceSummary, summary);
  return exportBookJson(again.book);
}
const source = portableBook();
const b = parseBookJson(JSON.stringify(source)).book;
const raw = exportBookJson(b);
const saved = await verify(raw);
await verify(raw);
await verify(saved);
b.chapters.reverse();
await verify(exportBookJson(b));
console.log(
  "PASS the reference implementation",
  rev,
  "preview, import, reference rebase and JSON export via memory store",
);
console.log(
  "PASS 4 imports including duplicate, second round trip and chapter reorder,",
  tested.size,
  "distinct chapter, actor, event, line and node IDs",
);
