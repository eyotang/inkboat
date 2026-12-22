import test from "node:test";
import assert from "node:assert/strict";
import { saveBookFile } from "../src/persistence/bookExport.ts";
import { decodeGb18030 } from "../src/exchange/bookEncoding.ts";
import { book } from "../src/core/library.ts";
import {
  bookDirectory,
  selectionCount,
  parseBookText,
  exportBookText,
  exportFilename,
  bookDrop,
} from "../src/core/bookTransfer.ts";
import {
  decodeBookBytes,
  exportBookJson,
  parseBookJson,
} from "../src/exchange/bookTransfer.ts";
import { readTransfer } from "../src/exchange/legacy.ts";

test("砚舟 TXT 识别按卷重排的章、节、回和序号回指，保留开篇及空章节", () => {
  const original =
    "\uFEFF\r\n第一卷 独岛\r\n\r\n第一章：风\r\n他向山走去。\r\n第二章正文中，过去的事重演。\r\n第一百零五节 追忆\r\n第三章 再提及\r\n第一百零六节正文，回首记忆\r\n第一百零六章\r\n第二卷\r\n第一回 归来\r\n尾声";
  const { book: b } = parseBookText("海面.TXT", original);
  assert.equal(b.name, "海面");
  assert.deepEqual(b.volumeNames, ["第一卷 独岛", "第二卷"]);
  assert.deepEqual(
    b.chapters.map((c) => c.title),
    ["第一章：风", "第一百零五节 追忆", "第一百零六章", "第一回 归来"],
  );
  assert.equal(b.chapters[1].body, "第三章 再提及\n第一百零六节正文，回首记忆");
  assert.equal(b.chapters[2].body, "");
  assert.equal(
    parseBookText("雪.txt", "前文\n第1章\n雪").book.chapters[0].body,
    "前文",
  );
  assert.equal(
    parseBookText("雪.txt", "前文\n第1章\n雪", false).book.chapters[0].body,
    "前文\n第1章\n雪",
  );
});

test("整书与选章 TXT 区分标题简介，按目录合并，书籍私有设定不作为公开简介", () => {
  const b = parseBookText(
    "海.txt",
    "第一卷\n第一章\n海风。\n第二章\n鱼。\n第二卷\n第一回\n沙滩",
  ).book;
  b.notes = "不公开";
  b.profile.intro = "生命始于海洋。";
  const whole = exportBookText(b);
  assert.equal(
    whole,
    "书名：海\n简介：生命始于海洋。\n\n第一卷\n\n第一章\n\n海风。\n\n第二章\n\n鱼。\n\n第二卷\n\n第一回\n\n沙滩\n",
  );
  const next = parseBookText("备份.txt", whole, true, true).book;
  assert.equal(next.profile.intro, b.profile.intro);
  assert.equal(next.name, "海");
  assert.deepEqual(next.chapters, b.chapters);
  const chosen = new Set([2, 0]);
  assert.equal(
    exportBookText(b, chosen),
    "第一卷\n\n第一章\n\n海风。\n\n第二卷\n\n第一回\n\n沙滩\n",
  );
  assert.deepEqual(selectionCount(bookDirectory(b), chosen), {
    volumes: 2,
    chapters: 2,
    words: 5,
  });
  assert.throws(() => exportBookText(b, new Set()));
  delete b.profile;
  assert.equal(exportBookText(b).includes("不公开"), false);
  assert.equal(
    exportFilename("海/光", "TXT", new Date(2026, 5, 1), true),
    "海_光-20260601-章节合并.txt",
  );
});

test("中文 TXT 编码和本地拖拽，文件名、格式、控制字符与坏数据检查", () => {
  assert.equal(
    decodeBookBytes(new Uint8Array([0xff, 0xfe, 0x00, 0x4e]), true),
    "一",
  );
  assert.equal(
    decodeBookBytes(new Uint8Array([0xfe, 0xff, 0x4e, 0x00]), true),
    "一",
  );
  assert.equal(
    decodeBookBytes(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]), true),
    "中文",
  );
  assert.equal(
    decodeBookBytes(new TextEncoder().encode("中\u0000文\n"), true),
    "中文\n",
  );
  assert.throws(() => decodeBookBytes(new Uint8Array(700), true));
  assert.equal(bookDrop(["file:///tmp/%E6%B5%B7.txt"], []), "/tmp/海.txt");
  for (const uri of [
    "https://example.invalid/a.txt",
    "file:///tmp/a.zip",
    "file:///tmp/../a.json",
    "file:///tmp/a%2Fb.txt",
    "file://host/a.txt",
  ])
    assert.throws(() => bookDrop([uri], []));
  assert.throws(() => bookDrop(["file:///tmp/a.txt", "file:///tmp/b.txt"], []));
});

const fixture = () => ({
  version: 1,
  book: {
    id: 51,
    title: "归航",
    intro: "试读",
    platform: "番茄",
    extra: "原始字段",
  },
  volumes: [{ id: 2, bookId: "51", title: "卷", summary: "别删" }],
  chapters: [
    {
      id: 3,
      bookId: "51",
      volumeId: "2",
      title: "船",
      summary: "章纲",
      textContent: "夜航",
      contentJson: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "夜航" }] },
        ],
      },
    },
  ],
  reference: {
    outlineNodes: [
      { id: 1, bookId: "51", nodeType: 0, parentId: "0", title: "卷提纲" },
      {
        id: 2,
        bookId: "51",
        nodeType: 1,
        parentId: "1",
        title: "初遇",
        content: "落水",
      },
    ],
    characters: [
      { id: 4, bookId: "51", name: "船长", age: "三十", extra: { x: 2 } },
      { id: 5, bookId: "51", name: "商人" },
    ],
    characterRelations: [
      { id: 14, bookId: "51", fromId: 4, toId: 5, label: "旅伴" },
    ],
    worldSettings: [
      { id: 6, bookId: "51", name: "大海", relatedChapterIds: ["3"] },
    ],
    timelineEvents: [
      { id: 8, bookId: "51", title: "遇险", chapterId: "3", timeOrder: 10 },
    ],
    storylines: [{ id: 9, bookId: "51", name: "回归", firstChapterId: "3" }],
  },
});
test("原版单书 JSON 参考数据可编辑，再导出保留旧字段、关联、树和富文本，且不改原书", () => {
  const data = fixture();
  const { book: b, warning } = parseBookJson(JSON.stringify(data));
  assert.match(warning, /角色 2/);
  assert.equal(b.cards.length, 5);
  assert.equal(
    b.cards.some((c) => c.referenceId !== undefined),
    false,
  );
  b.cards.find((c) => c.title === "初遇").content = "海中";
  b.cards.find((c) => c.title === "商人").title = "旅客";
  b.cards.find((c) => c.title === "大海").content = "晴空";
  const before = JSON.stringify(b);
  const saved = exportBookJson(b);
  assert.equal(JSON.stringify(b), before);
  const next = JSON.parse(saved);
  assert.equal(next.book.extra, "原始字段");
  assert.equal(next.volumes[0].summary, "别删");
  assert.equal(next.chapters[0].summary, "章纲");
  assert.deepEqual(next.chapters[0].contentJson, data.chapters[0].contentJson);
  assert.equal(next.reference.outlineNodes[1].parentId, "1");
  assert.equal(next.reference.outlineNodes[1].content, "海中");
  assert.equal(next.reference.characters[1].name, "旅客");
  assert.deepEqual(next.reference.characters[0].extra, { x: 2 });
  assert.equal(next.reference.characterRelations[0].label, "旅伴");
  assert.deepEqual(next.reference.worldSettings[0].relatedChapterIds, ["3"]);
  assert.equal(next.reference.worldSettings[0].detail, "晴空");
  assert.deepEqual(next.reference.storylines, data.reference.storylines);
  assert.equal(next.reference.timelineEvents[0].chapterId, "3");
  assert.equal(readTransfer(saved).books[0].cards.length, 5);
  assert.equal(parseBookJson(saved).book.cards.length, 5);
});
test("本机新书 JSON 附带砚舟参考数据并可再次读写，不重复插入资料", () => {
  const b = book(1);
  b.cards = [
    { kind: "大纲", title: "开头", content: "晴", removed: false },
    { kind: "角色", title: "小蓝", content: "", removed: false },
    { kind: "设定", title: "大风", content: "十级", removed: false },
  ];
  const raw = exportBookJson(b);
  const incoming = parseBookJson(raw).book;
  incoming.cards[1].title = "小叶";
  const next = JSON.parse(exportBookJson(incoming));
  assert.equal(next.reference.characters.length, 1);
  assert.equal(next.reference.characters[0].name, "小叶");
  assert.equal(next.reference.outlineNodes[0].content, "晴");
});
test("单书 JSON 拒绝混入其它书、重复章节、错误分卷及整个书库", () => {
  for (const change of [
    (d) => (d.reference.characters[1].bookId = "52"),
    (d) => (d.chapters[0].bookId = 52),
    (d) => d.chapters.push(d.chapters[0]),
    (d) => (d.chapters[0].volumeId = 888),
  ]) {
    const data = fixture();
    change(data);
    assert.throws(() => parseBookJson(JSON.stringify(data)));
  }
  assert.throws(() =>
    parseBookJson(JSON.stringify({ books: [book(1)], index: 0 })),
  );
});

test("离线 GB18030 映射与本机 ICU 对所有双字节、四字节 BMP 以及两个补充平面边界一致", () => {
  const all = [];
  for (let lead = 129; lead < 255; lead++)
    for (let tail = 64; tail < 255; tail++)
      if (tail !== 127) all.push(lead, tail);
  for (let pointer = 0; pointer <= 39419; pointer++)
    all.push(
      129 + Math.floor(pointer / 12600),
      48 + (Math.floor(pointer / 1260) % 10),
      129 + (Math.floor(pointer / 10) % 126),
      48 + (pointer % 10),
    );
  all.push(144, 48, 129, 48, 227, 50, 154, 53);
  const bytes = Uint8Array.from(all);
  const expected = new TextDecoder("gb18030", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  assert.equal(decodeGb18030(bytes), expected);
  for (const bad of [
    [255],
    [129],
    [129, 127],
    [129, 48],
    [129, 48, 129, 0],
    [132, 49, 165, 48],
    [227, 50, 154, 54],
  ])
    assert.equal(decodeGb18030(Uint8Array.from(bad)), null);
});

test("单书导出始终写入指定目录、校验写入结果并且取消不再写新文件", async () => {
  const copies = new Map(),
    dirs = new Set();
  const disk = {
    dataDir: "/test",
    ensureDirectory: async (dir) => dirs.add(dir),
    atomic: async (path, raw) => copies.set(path, raw),
    readText: async (path) => copies.get(path),
  };
  const opts = {
    name: "../雪/原",
    format: "TXT",
    raw: "本地合成稿",
    merge: false,
  };
  const path = await saveBookFile(disk, opts, () => true);
  assert.match(path, /^\/test\/单书导出-\d+-[a-z0-9]+\/_雪_原-\d{8}\.txt$/);
  assert.equal(copies.get(path), opts.raw);
  const other = await saveBookFile(disk, opts, () => true);
  assert.notEqual(path, other);
  assert.equal(dirs.size, 2);
  await assert.rejects(
    saveBookFile(
      { ...disk, readText: async () => "错误内容" },
      opts,
      () => true,
    ),
  );
  let active = true;
  const count = copies.size;
  assert.equal(
    await saveBookFile(
      {
        ...disk,
        ensureDirectory: async () => {
          active = false;
        },
      },
      opts,
      () => active,
    ),
    undefined,
  );
  assert.equal(copies.size, count);
});
