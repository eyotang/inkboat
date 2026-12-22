import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode, book } from "../src/core/library.ts";
import { validateCards } from "../src/core/cards.ts";
import {
  listWordLibrary,
  searchWordLibrary,
  wordText,
  sourceLabel,
  aliasOwners,
  saveCommonWord,
  removeCommonWord,
} from "../src/core/wordLibrary.ts";
import { readReferences, referenceWriter } from "../src/exchange/references.ts";
import { exportBookJson, parseBookJson } from "../src/exchange/bookTransfer.ts";
import { singleBook, readTransfer } from "../src/exchange/legacy.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";

const card = (kind, title, extra = {}) => ({
  kind,
  title,
  content: "",
  removed: false,
  ...extra,
});
const labels = (entries) => entries.map((e) => e.text);
test("按自定义、角色、别名和设定顺序合并，去重，不复制派生名称或泄漏待核实资料", () => {
  const cards = [
    card("角色", " 林远 ", {
      character: { aliases: [" 林远 ", "灯叔", "船长", "灯叔"] },
    }),
    card("设定", "船长"),
    card("词库", "船长", { content: "旧笔记" }),
    card("角色", "张大", { character: { aliases: ["灯叔"] } }),
    card("角色", "已删", { removed: true }),
    card("设定", "未核实", { referenceId: 11 }),
    card("词库", "旧包词条", { referenceId: 12 }),
    card("词库", "", { content: " 码头 " }),
    card("词库", "", { content: "多行\n笔记" }),
  ];
  validateCards(cards);
  const before = structuredClone(cards);
  const words = listWordLibrary(cards);
  assert.deepEqual(labels(words), ["船长", "码头", "林远", "灯叔", "张大"]);
  assert.equal(aliasOwners(words[3]), "林远、张大");
  assert.equal(sourceLabel(words[0]), "自定义 · 别名 · 设定");
  assert.equal(words[0].custom, cards[2]);
  assert.equal(words[2].custom, undefined);
  assert.deepEqual(labels(listWordLibrary(cards, () => true)), [
    "船长",
    "旧包词条",
    "码头",
    "林远",
    "灯叔",
    "张大",
    "未核实",
  ]);
  assert.deepEqual(cards, before);
});
test("搜索去空白并按原序稳定分层，拼音支持多音字、连续缩写与单字前缀", () => {
  const entries = listWordLibrary(
    [
      "长安",
      "Z A",
      "za-旧港",
      "xZA",
      "ZA",
      "早安",
      "赵阿姨",
      "张三安",
      "张安心",
      "重庆",
    ].map((t) => card("词库", t)),
  );
  const find = (q) => labels(searchWordLibrary(entries, q));
  assert.deepEqual(find(" z A "), [
    "ZA",
    "za-旧港",
    "xZA",
    "长安",
    "Z A",
    "早安",
    "赵阿姨",
    "张安心",
  ]);
  assert.deepEqual(find("chang an"), ["长安"]);
  assert.deepEqual(find("Zhang An"), ["长安", "张安心"]);
  assert.deepEqual(find("cq"), ["重庆"]);
  assert.deepEqual(find("zhongq"), ["重庆"]);
  assert.deepEqual(find("zzzz"), []);
  assert.equal(searchWordLibrary(entries, " "), entries);
});
test("自定义词条校验、单行 Unicode 边界和引用身份，删除不清除别名、备注或书稿", () => {
  const lib = initial(),
    b = lib.books[0];
  b.chapters[0].body = "船长看海。";
  b.cards.push(card("角色", "看海", { character: { aliases: ["船长"] } }));
  const word = saveCommonWord(b.cards, " 船长 ");
  word.content = "旧卡备注";
  const old = listWordLibrary(b.cards)[0];
  assert.equal(wordText(word), "船长");
  assert.throws(() => saveCommonWord(b.cards, "船长"), /已存在/);
  assert.throws(() => saveCommonWord(b.cards, "\n\t"), /请输入/);
  assert.throws(() => saveCommonWord(b.cards, "a\nb"), /单行/);
  assert.throws(() => saveCommonWord(b.cards, "🌙".repeat(201)), /200/);
  saveCommonWord(b.cards, "🌙".repeat(200));
  assert.throws(() => saveCommonWord([], "另一本书", old), /不存在/);
  saveCommonWord(b.cards, "掌灯人", old);
  assert.throws(() => removeCommonWord(b.cards, old), /不存在/);
  assert.throws(
    () =>
      removeCommonWord(
        b.cards,
        listWordLibrary(b.cards).find((w) => w.text === "船长"),
      ),
    /不存在/,
  );
  removeCommonWord(b.cards, listWordLibrary(b.cards)[0]);
  const restored = decode(JSON.stringify(lib)).books[0];
  assert.equal(restored.cards[1].removed, true);
  assert.equal(restored.cards[1].content, "旧卡备注");
  assert.deepEqual(restored.cards[0].character.aliases, ["船长"]);
  assert.equal(restored.chapters[0].body, "船长看海。");
});
test("原生 JSON 的 commonWords 支持旧版单书、新建、删除与反复往返，保留扩展字段和卡片备注", () => {
  const b = book(1);
  b.chapters[0].body = "雾夜。";
  const raw = singleBook(b);
  assert.equal(raw.reference, undefined);
  raw.reference = {
    commonWords: [
      { id: 41, text: "旧港", source: "保留" },
      { id: 42, text: "海角" },
    ],
  };
  delete raw.inkboat;
  const { book: one, warning } = parseBookJson(JSON.stringify(raw));
  assert.match(warning, /常用词 2/);
  assert.deepEqual(labels(listWordLibrary(one.cards)), ["旧港", "海角"]);
  const [first, second] = listWordLibrary(one.cards);
  saveCommonWord(one.cards, "新港", first);
  removeCommonWord(one.cards, second);
  saveCommonWord(one.cards, "船长").content = "本机备注";
  const file = JSON.parse(exportBookJson(one));
  assert.deepEqual(file.reference.commonWords[0], {
    id: 41,
    text: "新港",
    source: "保留",
  });
  assert.equal(file.reference.commonWords.length, 2);
  assert.deepEqual(
    file.reference.commonWords.map((x) => x.text),
    ["新港", "船长"],
  );
  const round = readTransfer(JSON.stringify(file)).books[0];
  assert.equal(round.cards.at(-1).content, "本机备注");
  assert.equal(round.cards[1].removed, true);
  assert.deepEqual(
    singleBook(round).reference.commonWords,
    file.reference.commonWords,
  );
  saveCommonWord(round.cards, "副船长", listWordLibrary(round.cards)[1]);
  const next = JSON.parse(exportBookJson(round));
  assert.deepEqual(
    next.reference.commonWords.map((x) => x.text),
    ["新港", "副船长"],
  );
  assert.equal(
    next.reference.commonWords[1].id,
    file.reference.commonWords[1].id,
  );
  assert.equal(round.chapters[0].body, "雾夜。");
  raw.inkboat = singleBook(b).inkboat;
  raw.inkboat.cards.push(card("词库", "旧港", { content: "迁移前的备注" }));
  const older = readTransfer(JSON.stringify(raw)).books[0];
  assert.equal(older.cards[0].content, "迁移前的备注");
  assert.deepEqual(
    singleBook(older).reference.commonWords,
    raw.reference.commonWords,
  );
});
test("书库 ZIP 和回写原包只变更所选作品，保留未知字段、词条标识和其他作品", () => {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2 });
  data.lastBookId = 2;
  saveCommonWord(data.books[0].cards, "旧港");
  saveCommonWord(data.books[1].cards, "别书词条");
  const parts = unpack(exportArchive(data));
  const read = (parts) =>
    JSON.parse(new TextDecoder().decode(parts.files["idb/reference.json"]));
  const source = read(parts);
  source.records[0].value.commonWords[0].note = "原包附加字段";
  parts.files["idb/reference.json"] = new TextEncoder().encode(
    JSON.stringify(source),
  );
  const zip = pack(parts),
    copy = importArchive(zip, "A").data;
  assert.deepEqual(listWordLibrary(copy.books[0].cards), []);
  const words = listWordLibrary(copy.books[0].cards, () => true);
  saveCommonWord(copy.books[0].cards, "新港", words[0]);
  saveCommonWord(copy.books[0].cards, "船长");
  const result = read(unpack(exportArchive(copy, zip)));
  assert.deepEqual(result.records[1], source.records[1]);
  assert.deepEqual(result.records[0].value.commonWords[0], {
    ...source.records[0].value.commonWords[0],
    text: "新港",
  });
  assert.equal(result.records[0].value.commonWords[1].text, "船长");
  removeCommonWord(
    copy.books[0].cards,
    listWordLibrary(copy.books[0].cards, () => true)[0],
  );
  const deleted = read(unpack(exportArchive(copy, zip)));
  assert.deepEqual(
    deleted.records[0].value.commonWords.map((w) => w.text),
    ["船长"],
  );
});
test("拒绝跨书、非法来源和重复词条编号，未映射原词条保持原样", () => {
  const table = {
    db: "ew-local-reference",
    records: [
      { key: "1", value: { version: 1, bookId: "1", commonWords: [] } },
    ],
  };
  const doc = table.records[0].value;
  for (const words of [
    {},
    [{ id: "1", text: "串号" }],
    [
      { id: 2, text: "甲" },
      { id: 2, text: "乙" },
    ],
    [{ id: 1, text: "甲", bookId: 2 }],
    [{ id: 3, text: "甲\n乙" }],
  ]) {
    doc.commonWords = words;
    assert.throws(() => readReferences(table, "1"));
  }
  doc.commonWords = [{ id: 9, text: "未映射" }];
  assert.throws(
    () =>
      referenceWriter(table)(
        "1",
        [card("词库", "伪造", { referenceId: 7 })],
        true,
      ),
    /归属/,
  );
  referenceWriter(table)("1", [card("词库", "本书词")], true);
  assert.deepEqual(
    doc.commonWords.map((w) => w.text),
    ["未映射", "本书词"],
  );
});
