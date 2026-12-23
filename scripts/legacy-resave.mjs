import { referenceUrl } from "./reference-root.mjs";
// Execute only reference transforms from the neighbouring source tree. No
// desktop bridge, IDB, network, real profile, or files supplied by a user.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { initial } from "../src/core/library.ts";
import { exportArchive, unpack, digest } from "../src/exchange/archive.ts";
import { readReferences } from "../src/exchange/references.ts";
function source(file) {
  const raw = readFileSync(
    new URL("src/" + file + ".ts", referenceUrl),
    "utf8",
  );
  console.log(file, createHash("sha256").update(raw).digest("hex"));
  return raw;
}
function section(text, first, last) {
  const start = text.indexOf(first),
    end = last ? text.indexOf(last, start + first.length) : text.length;
  assert.ok(start !== -1 && end > start, first);
  return text.slice(start, end);
}
const store = source("storage/local-reference-store"),
  transfer = source("storage/local-reference-transfer"),
  relations = source("storage/local-reference-relations"),
  characters = source("storage/local-reference"),
  plot = source("storage/local-reference-plot"),
  aliases = source("utils/character-aliases");
const fragments = [
  section(store, "const emptyDoc =", "const openDb ="),
  section(store, "export const bookKey =", "function normalizeReferenceDoc"),
  section(store, "export const ok =", "export const nextLocalId ="),
  section(store, "export const idSet =", "\n\n"),
  section(
    aliases,
    "export const normalizeCharacterAliases =",
    "export const getCharacterNames",
  ),
  section(
    transfer,
    "export const exportLocalBookReference =",
    "export const summarizeBookReference",
  ),
  section(transfer, "export const importLocalBookReference ="),
  section(
    relations,
    "const samePair =",
    "export const listLocalCharacterRelations",
  ),
  section(
    relations,
    "export const addLocalCharacterRelation =",
    "export const saveLocalCharacterCanvasPositions",
  ),
  section(
    characters,
    "export const updateLocalCharacter =",
    "export const listLocalCharacterGroups",
  ),
  section(
    plot,
    "export const addLocalTimelineEvent =",
    "export const saveLocalTimelineEventOrder",
  ),
];
const api = runInNewContext(
  stripTypeScriptTypes(
    fragments.join("\n").replaceAll("export const ", "const "),
  ) +
    "\n;({emptyDoc,exportLocalBookReference,importLocalBookReference,updateLocalCharacter,deleteLocalCharacters,addLocalCharacterRelation,updateLocalCharacterRelation,deleteLocalCharacterRelations,addLocalTimelineEvent,updateLocalTimelineEvent,deleteLocalTimelineEvents})",
  {
    LOCAL_USER_ID: "guest",
    nowIso: () => "2026-01-01",
    nextLocalId: () => ++seq,
    readDoc: async (id) => docs.get(String(id)),
    mutateDoc: async (id, fn) => fn(docs.get(String(id))),
    findBookIdByEntity: async (id, select) =>
      [...docs.keys()].find((k) =>
        select(docs.get(k)).some((item) => item.id === id),
      ),
  },
  { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } },
);
let seq = 100;
const docs = new Map();
const library = initial();
library.books[0].cards = [
  {
    kind: "角色",
    title: "甲",
    content: "手写备注",
    removed: true,
    node: 1,
    links: [{ to: 2, label: "去" }],
  },
  {
    kind: "角色",
    title: "乙",
    content: "",
    removed: false,
    node: 2,
    links: [{ to: 1, label: "回" }],
  },
  {
    kind: "时间线",
    title: "旧事",
    content: "旧",
    removed: true,
    node: 3,
    links: [{ to: 4, label: "铺垫" }],
  },
  { kind: "时间线", title: "新事", content: "新", removed: false, node: 4 },
];
const zip = exportArchive(library),
  hash = digest(zip);
const record = JSON.parse(
  new TextDecoder().decode(unpack(zip).files["idb/reference.json"]),
).records[0];
const src = Object.assign(api.emptyDoc("1"), record.value);
docs.set("1", src);
docs.set("2", api.emptyDoc("2"));
const json = JSON.stringify(await api.exportLocalBookReference(1));
await api.importLocalBookReference(2, JSON.parse(json), new Map());
const doc = docs.get("2"),
  [a, b] = doc.characters,
  edge = doc.characterRelations[0],
  [event, target] = doc.timelineEvents;
const inspect = (step) => {
  const copy = JSON.parse(JSON.stringify(doc));
  const cards = readReferences({ records: [{ key: "2", value: copy }] }, "2");
  console.log(
    step,
    JSON.stringify(
      cards.map((c) => [
        c.title,
        c.removed,
        c.content,
        c.links?.map((l) => l.label),
      ]),
    ),
  );
  return cards;
};
let cards = inspect("原版参考导出、重编号、导入");
assert.equal(cards[0].removed, true);
assert.equal(cards[1].links[0].label, "回");
assert.equal(cards[2].links[0].label, "铺垫");
await api.updateLocalCharacter({ id: a.id, name: "甲改" });
await api.updateLocalCharacterRelation({ id: edge.id, label: "去改" });
await api.updateLocalTimelineEvent({
  id: event.id,
  bookId: "2",
  summary: "原版编辑",
});
cards = inspect("原版字段编辑再保存");
assert.equal(cards[0].content, "手写备注");
assert.equal(cards[0].removed, true);
assert.equal(cards[0].links[0].label, "去改");
assert.equal(cards[1].links[0].label, "回");
assert.equal(cards[2].content, "原版编辑");
await api.deleteLocalCharacterRelations({ ids: [edge.id] });
await api.addLocalCharacterRelation({
  bookId: "2",
  fromId: a.id,
  toId: b.id,
  label: "去改",
});
cards = inspect("原版删除并重建关系");
assert.equal(cards[1].links, undefined);
await api.addLocalTimelineEvent({
  bookId: "2",
  title: "第三事件",
  summary: "另",
  relatedEventIds: [],
});
const third = doc.timelineEvents.at(-1);
await api.updateLocalTimelineEvent({
  id: event.id,
  bookId: "2",
  relatedEventIds: [String(third.id)],
});
assert.throws(() => inspect("原版同长度改换端点"), /时间线连线端点/);
console.log("PASS 拒绝旧标签移到第三事件");
await api.updateLocalTimelineEvent({
  id: event.id,
  bookId: "2",
  relatedEventIds: [String(target.id)],
});
await api.deleteLocalTimelineEvents({ ids: [event.id] });
await api.addLocalTimelineEvent({
  bookId: "2",
  title: "旧事",
  summary: "原版编辑",
  relatedEventIds: [String(target.id)],
});
cards = inspect("原版删除并重建事件");
const replacement = cards.find((c) => c.title === "旧事");
assert.equal(replacement.removed, false);
assert.equal(replacement.links[0].label, "关联");
await api.deleteLocalCharacters({ ids: [a.id] });
assert.equal(doc.characterRelations.length, 0);
assert.ok(
  !inspect("原版删除角色并级联清除连线").some((c) => c.title === "甲改"),
);
assert.equal(digest(zip), hash);
console.log("PASS 源包保持不变", hash);
