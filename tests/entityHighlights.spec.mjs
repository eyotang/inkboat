import test from "node:test";
import assert from "node:assert/strict";
import {
  atPosition,
  describeEntity,
  entityIndex,
  entityWindow,
} from "../src/core/entityHighlights.ts";
import { book, decode, initial } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { highlightPreferences } from "../src/exchange/entityHighlights.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import { singleBook } from "../src/exchange/legacy.ts";

const key = "ew-writing-entity-highlight-dismissed";
const actor = (title, aliases = []) => ({
  kind: "角色",
  title,
  character: { aliases, role: 0 },
  content: "",
  removed: false,
});
const place = (title, content = "") => ({
  kind: "设定",
  title,
  world: { type: 0 },
  content,
  removed: false,
});
const names = (index, body) => index.scan(body).map((s) => s.group.name);
const round = (d) => decode(JSON.stringify(d));

test("角色本名、别名和同名设定按匹配称呼合组，保留原身份和顺序", () => {
  const first = {
      ...actor(" 沈川 ", [" 潮生 ", "沈川", "潮生", "  ", "阿川"]),
      materialId: 12,
    },
    second = { ...actor("潮生"), materialId: 2 },
    third = { ...actor("阿远", ["潮生"]), node: 1 },
    world = place("潮生"),
    cards = [
      world,
      second,
      first,
      third,
      first,
      { ...actor("旧称"), removed: true },
      { ...place("遗址"), removed: true },
      { ...actor("  ", ["空名"]) },
      { ...place("卷一"), kind: "大纲" },
    ];
  const before = structuredClone(cards);
  const all = entityIndex(cards, []);
  assert.deepEqual(all.groups.get("潮生").cards, [third, first, second, world]);
  assert.deepEqual(all.groups.get("沈川").cards, [first]);
  const body = "沈川又名阿川，潮生、阿远。旧称、遗址、卷一、空名。";
  assert.deepEqual(names(all, body), ["沈川", "阿川", "潮生", "阿远"]);
  const partial = entityIndex(cards, ["潮生", "沈川"]);
  assert.deepEqual(names(partial, body), ["阿川", "阿远"]);
  assert.equal(
    describeEntity(partial.groups.get("阿川").cards[0]).name,
    "沈川",
  );
  assert.deepEqual(names(all, body), ["沈川", "阿川", "潮生", "阿远"]);
  assert.deepEqual(cards, before);
});

test("最长名称优先，不再命中内部短称，符号按字面匹配，非 BMP 按 UTF-16 定位", () => {
  const index = entityIndex(
    [
      "港",
      "灯塔",
      "港灯",
      "旧港",
      "旧港灯塔",
      "𠮷",
      "⛵️",
      "[潮]",
      "(浪).*",
      "A+B",
    ].map((x) => place(x)),
    [],
  );
  const body = "🌊旧港灯塔旧港𠮷，⛵️[潮]，(浪).*、A+B";
  const spans = index.scan(body, 80);
  assert.deepEqual(
    spans.map((s) => s.group.name),
    ["旧港灯塔", "旧港", "𠮷", "⛵️", "[潮]", "(浪).*", "A+B"],
  );
  assert.deepEqual(
    spans.slice(0, 3).map(({ from, to }) => [from, to]),
    [
      [82, 86],
      [86, 88],
      [88, 90],
    ],
  );
  for (const s of spans) {
    assert.equal(body.slice(s.from - 80, s.to - 80), s.group.name);
    assert.equal(atPosition(spans, s.from), s);
    assert.equal(atPosition(spans, s.to - 1), s);
  }
  assert.equal(atPosition(spans, 81), undefined);
  assert.equal(atPosition(spans, spans.at(-1).to + 1), undefined);
  assert.equal(atPosition([], 0), undefined);
  assert.deepEqual(entityIndex([], []).scan(body), []);
});

test("拉丁字母、数字、下划线有词界，中文可紧邻叙述，拒绝长词后不会再回退匹配内部短词", () => {
  const index = entityIndex(
    [actor("Ann", ["Éva", "A1", "林A", "林", "_B", "潮"])],
    [],
  );
  const cases = [
    ["Ann Ann. 她说Ann来了 ann", ["Ann", "Ann", "Ann"]],
    ["JoAnn Anna _Ann Ann_ 1Ann Ann7 éAnn Anné", []],
    ["她喊Éva，Éva! XÉva Éva2", ["Éva", "Éva"]],
    ["A1_ 9A1 A12 A1！._B 7_B _B_", ["A1", "_B"]],
    ["A林A去林AB，a潮b，林", ["林A", "潮", "林"]],
  ];
  for (const [body, want] of cases)
    assert.deepEqual(names(index, body), want, body);
});

test("只索引前 500 名有效角色，设定不占名额，同一段长稿重复匹配仍可二分定位", () => {
  const cards = [
    { ...actor("已删除"), removed: true },
    place("岛"),
    ...Array.from({ length: 501 }, (_, i) =>
      actor("第" + (i + 1) + "人", ["别称" + (i + 1)]),
    ),
    place("海"),
  ];
  const index = entityIndex(cards, []);
  assert.deepEqual(names(index, "第500人、别称500、第501人、别称501、岛、海"), [
    "第500人",
    "别称500",
    "岛",
    "海",
  ]);
  const spans = index.scan("🌊海".repeat(10000));
  assert.equal(spans.length, 10000);
  assert.equal(atPosition(spans, 29999), spans[9999]);
});

test("悬浮资料取角色结构化字段、设定 HTML 纯文与原类型，长文本省略不切断代理对", () => {
  const person = actor("沈川");
  Object.assign(person.character, {
    appearance: "黑衣",
    personality: "寡言",
    background: "住在\n 旧港",
    ability: "掌灯",
  });
  person.content = "独立备注";
  assert.deepEqual(describeEntity(person), {
    kind: "角色",
    name: "沈川",
    label: "主角",
    summary: "外貌：黑衣；性格：寡言；背景：住在 旧港；能力：掌灯",
  });
  const world = place(
    "灯塔",
    "<p>看见<strong>礁石</strong>&amp;灯</p><p>读&nbsp;诗</p>",
  );
  assert.deepEqual(describeEntity(world), {
    kind: "设定",
    name: "灯塔",
    label: "地理位置",
    summary: "看见礁石&灯 读 诗",
  });
  assert.equal(
    describeEntity({
      ...world,
      material: { plainHtml: true },
      world: { type: 3 },
    }).summary,
    world.content,
  );
  assert.equal(
    describeEntity({ ...world, world: { type: 3 } }).label,
    "物品道具",
  );
  assert.equal(describeEntity({ ...world, world: undefined }).label, "其他");
  assert.equal(
    describeEntity({ ...person, character: undefined }).label,
    "角色",
  );
  const prefix = "潮".repeat(119);
  assert.equal(
    describeEntity(place("海", prefix + "灯")).summary,
    prefix + "灯",
  );
  assert.equal(
    describeEntity(place("海", prefix + "🌊灯")).summary,
    prefix + "...",
  );
});

test("旧库默认开启，显式关闭与各书取消名单可重开，非法配置和回收站坏记录被拒", () => {
  const data = initial();
  delete data.preferences.entityHighlightEnabled;
  assert.equal(round(data).preferences.entityHighlightEnabled, true);
  assert.equal(round(data).books[0].dismissedHighlights, undefined);
  data.preferences.entityHighlightEnabled = false;
  data.books.push({ ...book(2), dismissedHighlights: [] });
  data.books[0].dismissedHighlights = ["潮生", "阿川"];
  const restored = round(data);
  assert.equal(restored.preferences.entityHighlightEnabled, false);
  assert.deepEqual(
    restored.books.map((b) => b.dismissedHighlights),
    [["潮生", "阿川"], []],
  );
  for (const enabled of [0, 1, "false", {}, []]) {
    const broken = structuredClone(data);
    broken.preferences.entityHighlightEnabled = enabled;
    assert.throws(() => round(broken), /角色设定高亮偏好/);
  }
  for (const bad of ["潮生", null, {}, [0], [" "], ["潮生", "潮生"], [null]]) {
    for (const trash of [false, true]) {
      const broken = structuredClone(data);
      const owner = broken.books[1];
      owner.dismissedHighlights = bad;
      if (trash) broken.trash.push({ book: broken.books.pop(), position: 1 });
      assert.throws(() => round(broken), /已取消的高亮名称/);
    }
  }
});

test("砚舟设置按书清理空白、重复和非字符串，读取不回写，明确清空只移除目标键", () => {
  const old = {
    1: [" 潮生 ", "潮生", 3, null, "", " ", "阿川"],
    2: [],
    4: { future: true },
    global: ["旧记录"],
    constructor: ["保留"],
  };
  const settings = {
    [key]: JSON.stringify(old, null, 2),
    "ew-unrelated": "原样",
  };
  const before = structuredClone(settings);
  const h = highlightPreferences(settings);
  assert.deepEqual(h.read("1"), ["潮生", "阿川"]);
  for (const id of ["2", "3", "4", "toString"])
    assert.equal(h.read(id), undefined);
  h.save("1", undefined);
  h.finish();
  assert.deepEqual(settings, before);
  h.save("1", []);
  h.save("3", ["沈川"]);
  assert.deepEqual(settings, before);
  h.finish();
  const expect = structuredClone(old);
  delete expect[1];
  expect[3] = ["沈川"];
  assert.deepEqual(JSON.parse(settings[key]), expect);
  assert.equal(settings["ew-unrelated"], "原样");
});

function fixture(name, hidden) {
  const data = initial(),
    owner = data.books[0];
  owner.name = name;
  owner.cards = [
    actor("沈川", ["潮生", "阿川"]),
    place("潮生", "<p>旧港习俗</p>"),
  ];
  owner.chapters[0].body = "沈川、阿川、潮生";
  if (hidden !== undefined) owner.dismissedHighlights = hidden;
  return data;
}
const restore = (bytes) => round(importArchive(bytes, "合成高亮备份").data);
const records = (bytes) => JSON.parse(unpack(bytes).settings[key] ?? "{}");
const visible = (b) =>
  names(entityIndex(b.cards, b.dismissedHighlights ?? []), b.chapters[0].body);
function source(settings) {
  const pkg = unpack(exportArchive(fixture("旧港", undefined)));
  // Mimic the original app, including spacing retained in old metadata.
  pkg.settings = settings;
  pkg.files["local-storage.json"] = new TextEncoder().encode(
    JSON.stringify(settings, null, 2),
  );
  return pack(pkg);
}
test("新 ZIP 依实际书号写取消项，回读区分同名作品；全局开关归入编辑器设置且不混入单书", () => {
  const data = fixture("夜航", ["潮生"]);
  data.preferences.entityHighlightEnabled = false;
  data.books[0].localBookId = 54;
  const other = fixture("夜航", ["阿川", "沈川"]).books[0];
  other.localBookId = 99;
  data.books.push(other);
  data.lastBookId = 99;
  const before = structuredClone(data);
  const zip = exportArchive(data);
  assert.deepEqual(data, before);
  assert.deepEqual(
    unpack(zip).lib.books.map((b) => b.id),
    [1, 2],
  );
  assert.deepEqual(records(zip), { 1: ["潮生"], 2: ["阿川", "沈川"] });
  assert.deepEqual(Object.keys(unpack(zip).settings), [key, "ew-writing-editor"]);
  assert.equal(JSON.parse(unpack(zip).settings["ew-writing-editor"]).entityHighlightEnabled, false);
  const restored = restore(zip);
  assert.equal(restored.preferences.entityHighlightEnabled, false);
  assert.deepEqual(restored.books.map(visible), [["沈川", "阿川"], ["潮生"]]);
  assert.deepEqual(
    restored.books.map((b) => b.dismissedHighlights),
    [["潮生"], ["阿川", "沈川"]],
  );
  for (const refs of [false, true])
    assert.doesNotMatch(
      JSON.stringify(singleBook(data.books[0], refs)),
      /dismissedHighlights|entityHighlightEnabled|ew-writing-entity-highlight-dismissed/,
    );
});

test("原 ZIP 首次添加取消名单后计数、摘要和读回一致，保留其他本机设置与原包", () => {
  const unrelated = {
    "ew-writing-positions": '{"1":{"1":{"pos":9}}}',
    "ew-writing-entity-highlight-enabled": "false",
  };
  const old = source(unrelated);
  const before = old.slice();
  const data = restore(old);
  assert.equal(data.preferences.entityHighlightEnabled, true);
  assert.equal(data.books[0].dismissedHighlights, undefined);
  assert.deepEqual(
    unpack(exportArchive(data, old)).files["local-storage.json"],
    unpack(old).files["local-storage.json"],
  );
  data.books[0].dismissedHighlights = ["潮生"];
  const edited = exportArchive(data, old);
  assert.deepEqual(unpack(edited).settings, {
    ...unrelated,
    [key]: JSON.stringify({ 1: ["潮生"] }),
  });
  assert.deepEqual(visible(restore(edited).books[0]), ["沈川", "阿川"]);
  assert.deepEqual(old, before);
});

test("增量 ZIP 替换、二次追加和全部恢复均沿用原书号，其他书和未来字段不丢失", () => {
  const others = { 88: ["原包保留"], global: ["备用"], future: { version: 3 } };
  const settings = {
    [key]: JSON.stringify({ 1: ["潮生"], ...others }),
    "ew-unknown": "原值",
  };
  const old = source(settings);
  let current = old;
  for (const hidden of [["阿川"], ["阿川", "沈川"], []]) {
    const data = restore(current);
    data.books[0].dismissedHighlights = hidden;
    current = exportArchive(data, current);
    assert.deepEqual(
      records(current),
      hidden.length ? { 1: hidden, ...others } : others,
    );
    assert.equal(unpack(current).settings["ew-unknown"], "原值");
    assert.deepEqual(
      restore(current).books[0].dismissedHighlights,
      hidden.length ? hidden : undefined,
    );
  }
  assert.deepEqual(unpack(old).settings, settings);
});

test("无法识别的旧设置只读保留，尝试覆写时停止，不变更源档", () => {
  for (const raw of ["{", "null", "[]", '"legacy"', "false"]) {
    const old = source({ [key]: raw });
    const data = restore(old);
    assert.equal(data.books[0].dismissedHighlights, undefined);
    assert.deepEqual(
      unpack(exportArchive(data, old)).files["local-storage.json"],
      unpack(old).files["local-storage.json"],
    );
    data.books[0].dismissedHighlights = ["潮生"];
    assert.throws(() => exportArchive(data, old), /高亮记录无法读取/);
    assert.equal(unpack(old).settings[key], raw);
  }
});

test("本地合并及跨批 ZIP 重编号后同一称呼按书独立，恢复其中一本不影响另一本", () => {
  const first = fixture("夜航", ["潮生"]),
    second = fixture("夜航", ["阿川"]);
  const a = exportArchive(first),
    b = exportArchive(second);
  appendLibrary(first, second);
  const local = round(first);
  assert.notEqual(local.books[0].localBookId, local.books[1].localBookId);
  const joint = combineArchives([a, b]);
  for (const bytes of [exportArchive(local), joint]) {
    const data = restore(bytes);
    assert.deepEqual(records(bytes), { 1: ["潮生"], 2: ["阿川"] });
    assert.deepEqual(data.books.map(visible), [
      ["沈川", "阿川"],
      ["沈川", "潮生"],
    ]);
    data.books[0].dismissedHighlights = [];
    assert.deepEqual(records(exportArchive(data, bytes)), { 2: ["阿川"] });
  }
  assert.deepEqual(records(a), { 1: ["潮生"] });
  assert.deepEqual(records(b), { 1: ["阿川"] });
});

test("完全未改的原包保留设置的原始字节，即使显示时清理了空名、重复项与旧格式", () => {
  const raw = JSON.stringify(
    { 1: [" 阿川 ", "阿川", null, "", 23], 2: { future: 9 } },
    null,
    2,
  );
  const old = source({ [key]: raw, "ew-unknown": "保留" });
  const data = restore(old);
  assert.deepEqual(data.books[0].dismissedHighlights, ["阿川"]);
  data.books[0].name = "仅改书名";
  const saved = exportArchive(data, old);
  assert.equal(unpack(saved).settings[key], raw);
  assert.deepEqual(
    unpack(saved).files["local-storage.json"],
    unpack(old).files["local-storage.json"],
  );
});

test("合并 ZIP 预留两侧孤立编号，不把删书前的隐藏名单分给重编号作品或既有作品", () => {
  const orphan = source({ [key]: JSON.stringify({ 2: ["旧书记录"] }) });
  const clean = exportArchive(fixture("新书", undefined));
  const twoBooks = fixture("甲", undefined);
  twoBooks.books.push({ ...book(2), name: "乙", localBookId: 2 });
  twoBooks.lastBookId = 2;
  const both = exportArchive(twoBooks);
  for (const pair of [
    [orphan, clean],
    [both, orphan],
    [orphan, both],
  ]) {
    const merged = combineArchives(pair),
      rows = records(merged);
    const ids = unpack(merged).lib.books.map((b) => String(b.id));
    assert.deepEqual(Object.values(rows), [["旧书记录"]]);
    assert.ok(!ids.includes(Object.keys(rows)[0]));
    assert.equal(ids.length, new Set(ids).size);
    const data = restore(merged);
    assert.ok(data.books.every((b) => b.dismissedHighlights === undefined));
    assert.deepEqual(records(exportArchive(data, merged)), rows);
  }
});

test("长章视口跨行、重叠和空隙按原生 UTF-16 边界裁剪，保留完整称呼", () => {
  const spans = entityIndex([actor("江南"), place("石桥")], []).scan(
    "江南🌊石桥，".repeat(33000),
    1,
  );
  for (const [start, end] of [
    [0, 2],
    [3, 5],
    [2, 6],
    [5, 7],
    [80000, 81234],
    [230993, Infinity],
    [240000, 250000],
  ]) {
    const { first, after } = entityWindow(spans, start, end);
    assert.deepEqual(
      spans.slice(first, after),
      spans.filter((s) => s.to > start && s.from < end),
    );
  }
});
