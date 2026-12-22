import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  adjacentMatch,
  applyMatches,
  bookIndex,
  matchOffsets,
  prepareMatches,
  replacementRange,
  protectedChapter,
  searchMatches,
  unchanged,
} from "../src/core/bookFind.ts";
import {
  activeFormat,
  chapter,
  decode,
  initial,
  restore,
  snapshot,
} from "../src/core/library.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";
import {
  databaseStatements,
  prepareDatabase,
  readDatabase,
} from "../src/exchange/database.ts";
import { editingBook } from "./editingBook.ts";

function fixture(...bodies) {
  const data = initial(),
    b = data.books[0];
  b.chapters = bodies.map((body, i) => ({ ...chapter(i + 1), body }));
  return { data, b };
}

const run = (text, mark) => ({
  type: "text",
  text,
  ...(mark ? { marks: [{ type: mark }] } : {}),
});
const paragraph = (...content) => ({ type: "paragraph", content });
function mark(c, ...content) {
  c.rich = { type: "doc", content };
  c.formatted = { body: c.body, doc: c.rich };
}

test("全书按字面搜索中文标点和特殊符号，按 UTF-16 返回不重叠的位置", () => {
  assert.deepEqual(matchOffsets("🌊沈川🌊沈川", "沈川"), [2, 6]);
  assert.deepEqual(matchOffsets("🌊沈川🌊沈川", "🌊"), [0, 4]);
  assert.deepEqual(matchOffsets("潮潮潮潮潮", "潮潮"), [0, 2]);
  assert.deepEqual(matchOffsets("“哥？”“哥?”", "“哥？”"), [0]);
  const { b } = fixture("📖.*[?] / .*[?]", "潮潮潮潮潮");
  const result = searchMatches(b, ".*[?]");
  assert.deepEqual(result.groups[0].offsets, [2, 10]);
  assert.equal(prepareMatches(result, "$&$1").edits[0].body, "📖$&$1 / $&$1");
  assert.equal(
    prepareMatches(searchMatches(b, "潮潮"), "海").edits[0].body,
    "海海潮",
  );
});

test("拒绝空关键词、跨段落查询或替换、无命中与原样替换，正文和历史保持不变", () => {
  const { b } = fixture("前\n后，前\r后，前\r\n后");
  const before = structuredClone(b);
  for (const term of ["", "前\n后", "前\r后", "前\r\n后", "不存在"]) {
    const result = searchMatches(b, term);
    assert.equal(result.total, 0);
    assert.throws(() => prepareMatches(result, "新"), /没有可替换/);
    assert.equal(adjacentMatch(result, b.chapters[0], 0, 1), null);
  }
  const result = searchMatches(b, "前");
  for (const value of ["换\n行", "\r", "换\r\n行"]) {
    assert.throws(() => prepareMatches(result, value), /跨段落/);
  }
  assert.throws(() => prepareMatches(result, "前"), /没有可替换/);
  assert.deepEqual(b, before);
});

test("结果摘要截取两侧时保留完整 emoji，压平空白但不改变原文偏移", () => {
  const left = "📖" + "甲".repeat(23),
    right = "乙".repeat(39) + "🌊";
  const { b } = fixture(
    "前" + left + "渡口" + right + "后",
    " \t雾\n\n渡口\n\t有船",
  );
  const [a, d] = searchMatches(b, "渡口").groups;
  assert.deepEqual([a.before, a.after, a.offsets], [left, right, [26]]);
  assert.deepEqual([d.before, d.after, d.offsets], [" 雾 ", " 有船", [5]]);
});

test("命中序号跳过未命中章，前后循环定位并从无匹配章节进入首尾", () => {
  const b = editingBook().books[0],
    [a, c, d, empty, e] = b.chapters;
  const result = searchMatches(b, "沈川");
  assert.equal(result.total, 7);
  assert.deepEqual(
    result.groups.map((g) => [g.first, g.offsets.length]),
    [
      [0, 4],
      [4, 1],
      [5, 1],
      [6, 1],
    ],
  );
  const order = [
    [a, 0],
    [a, 1],
    [a, 2],
    [a, 3],
    [c, 0],
    [d, 0],
    [e, 0],
  ];
  for (const dir of [-1, 1]) {
    let current = adjacentMatch(result, empty, 0, dir);
    const expected = dir === 1 ? order : [...order].reverse();
    for (const [owner, index] of [...expected, expected[0]]) {
      assert.equal(current.chapter, owner);
      assert.equal(current.index, index);
      current = adjacentMatch(result, current.chapter, current.index, dir);
    }
  }
  const only = searchMatches(b, "三年前的今天");
  for (const dir of [-1, 1])
    assert.deepEqual(adjacentMatch(only, a, 0, dir), { chapter: a, index: 0 });
});

test("替换跨粗体、斜体和表情符号的名字，保留软换行、段落属性与嵌套列表", () => {
  const { data, b } = fixture("📖沈🌊川。\n沈🌊川！\n沈🌊川\n后记"),
    c = b.chapters[0];
  const br = { type: "hardBreak" };
  const first = (...content) => ({
    ...paragraph(...content),
    attrs: { textAlign: "center" },
  });
  const list = (...content) => ({
    type: "bulletList",
    content: [{ type: "listItem", content: [paragraph(...content)] }],
  });
  const last = paragraph(run("后记", "strike"));
  mark(
    c,
    first(
      run("📖沈", "bold"),
      run("🌊", "underline"),
      run("川。", "italic"),
      br,
      run("沈🌊", "italic"),
      run("川！"),
    ),
    list(run("沈🌊川", "underline")),
    last,
  );
  const before = structuredClone(c);
  const result = searchMatches(b, "沈🌊川");
  assert.deepEqual(result.groups[0].offsets, [2, 8, 14]);
  const batch = prepareMatches(result, "岑野");
  assert.deepEqual(c, before);
  assert.equal(applyMatches(batch, b, "全书替换前", 20), 3);
  assert.equal(c.body, "📖岑野。\n岑野！\n岑野\n后记");
  assert.deepEqual(c.rich.content, [
    first(
      run("📖岑野", "bold"),
      run("。", "italic"),
      br,
      run("岑野", "italic"),
      run("！"),
    ),
    list(run("岑野", "underline")),
    last,
  ]);
  const reopened = decode(JSON.stringify(data)).books[0].chapters[0];
  assert.deepEqual(activeFormat(reopened), { body: c.body, doc: c.rich });
  assert.equal(restore(reopened, 0), true);
  assert.equal(reopened.body, before.body);
  assert.deepEqual(reopened.rich, before.rich);
  assert.deepEqual(reopened.formats[0], c.formatted);
});

test("单处删除只移除所选命中，保留空段和其他匹配，不跨出本章", () => {
  const { b } = fixture("灯塔\n灯塔\n灯塔", "灯塔");
  const [c, other] = b.chapters;
  mark(
    c,
    paragraph(run("灯塔")),
    paragraph(run("灯", "bold"), run("塔")),
    paragraph(run("灯塔", "italic")),
  );
  assert.throws(
    () => prepareMatches(searchMatches(b, "灯塔"), "", 1),
    /位置已变化/,
  );
  const result = searchMatches(b, "灯塔", [c]);
  for (const index of [-1, 1.5, 3])
    assert.throws(() => prepareMatches(result, "", index), /位置已变化/);
  const batch = prepareMatches(result, "", 1);
  other.body = "另章改动";
  assert.equal(unchanged(result, b, [c]), true);
  assert.equal(applyMatches(batch, b, "单处替换前", 20, [c]), 1);
  assert.equal(c.body, "灯塔\n\n灯塔");
  assert.deepEqual(c.rich.content, [
    paragraph(run("灯塔")),
    paragraph(),
    paragraph(run("灯塔", "italic")),
  ]);
  assert.deepEqual(c.history, ["灯塔\n灯塔\n灯塔"]);
  assert.equal(other.body, "另章改动");
  assert.deepEqual(other.history, []);
  assert.throws(
    () => applyMatches(batch, b, "单处替换前", 20, [c]),
    /范围已变化/,
  );
});

async function reopen(data, original) {
  const db = new DatabaseSync(":memory:");
  try {
    const { tables, assets } = prepareDatabase(exportArchive(data, original));
    db.exec([...databaseStatements(tables)].join(""));
    const sqlite = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      assets,
    );
    return {
      data: importArchive(sqlite.bytes, "sqlite").data,
      bytes: sqlite.bytes,
    };
  } finally {
    db.close();
  }
}

test("全书七处替换仅快照四个命中章，重开 SQLite 逐章恢复原稿并保留替换稿", async () => {
  const data = editingBook(),
    b = data.books[0];
  const [first, second, , , last] = b.chapters;
  first.listen = 8;
  snapshot(first, "本地自动快照");
  mark(
    second,
    ...second.body.split("\n").map((line) => paragraph(run(line, "bold"))),
  );
  last.volume = "第二卷";
  const original = structuredClone(b);
  const batch = prepareMatches(searchMatches(b, "沈川"), "沈青");
  assert.deepEqual(
    batch.edits.map((e) => e.count),
    [4, 1, 1, 1],
  );
  assert.deepEqual(b, original);
  assert.equal(applyMatches(batch, b, "全书替换前", 20), 7);
  assert.deepEqual(b.cards, original.cards);
  assert.deepEqual(b.chapters[3], original.chapters[3]);
  assert.equal(first.history.length, 2);
  assert.equal(first.versionMeta[1].remark, "本地自动快照");
  assert.equal(searchMatches(b, "沈川").total, 0);
  const { data: opened, bytes } = await reopen(data),
    book = opened.books[0];
  assert.equal(searchMatches(book, "沈青").total, 7);
  assert.equal(book.chapters[3].history.length, 0);
  for (const n of [0, 1, 2, 4]) {
    const c = book.chapters[n],
      old = original.chapters[n];
    assert.equal(c.listen, 0);
    assert.equal(c.body, old.body.replaceAll("沈川", "沈青"));
    assert.equal(c.history[0], old.body);
    assert.equal(c.versionMeta[0].remark, "全书替换前");
    assert.equal(c.history.length, old.history.length + 1);
    assert.equal(restore(c, 0), true);
    assert.equal(c.body, old.body);
    assert.equal(c.history[0], b.chapters[n].body);
  }
  const restored = (await reopen(opened, bytes)).data.books[0];
  assert.deepEqual(
    restored.chapters.map((c) => c.body),
    original.chapters.map((c) => c.body),
  );
  assert.deepEqual(
    activeFormat(restored.chapters[1]),
    original.chapters[1].formatted,
  );
  assert.equal(restore(restored.chapters[1], 0), true);
  assert.deepEqual(activeFormat(restored.chapters[1]), second.formatted);
});

test("工作流待写、生成中、待核对或排版异常的章仍可搜索，命中即阻止整批替换", () => {
  const protect = [
    ...["queued", "running", "review_required"].map((status) => (b, c) => {
      c.workflowId = "draft";
      b.workflow = { status, currentChapterId: "draft" };
    }),
    (_, c) => {
      c.step = { status: "pending" };
    },
    (_, c) => {
      c.workflowIncomplete = true;
    },
    (_, c) => {
      mark(c, paragraph(run(c.body)));
      c.formatted.body = "旧稿";
    },
    (_, c) => mark(c, paragraph(run("异文"))),
    (_, c) => mark(c, paragraph(run(c.body), { type: "image" })),
    (_, c) => {
      c.rich = { type: "doc", content: [] };
    },
  ];
  for (const lock of protect) {
    const { b } = fixture("潮水涨了", "潮退了");
    const [first, last] = b.chapters;
    lock(b, last);
    const before = structuredClone(b);
    assert.equal(protectedChapter(b, first), false);
    assert.equal(protectedChapter(b, last), true);
    const result = searchMatches(b, "潮");
    assert.equal(result.total, 2);
    assert.deepEqual(
      result.groups.map((g) => g.readOnly),
      [false, true],
    );
    assert.throws(() => prepareMatches(result, "海"), /暂不可替换/);
    assert.deepEqual(b, before);
    assert.equal(
      applyMatches(
        prepareMatches(searchMatches(b, "潮水"), "海水"),
        b,
        "全书替换前",
        20,
      ),
      1,
    );
    assert.deepEqual(last, before.chapters[1]);
  }
});

test("分批扫描固定搜索前的快照，扫描中改变的未命中章使结果失效", () => {
  const { b } = fixture("雾", "海", "雾雾");
  const { result, scan } = bookIndex(b, "雾");
  scan(result.revisions[0]);
  b.chapters[1].body = "海雾";
  result.revisions.slice(1).forEach(scan);
  assert.equal(result.total, 3);
  assert.equal(unchanged(result, b), false);
  assert.equal(searchMatches(b, "雾").total, 4);
});

test("确认前任一章的内容、排版、保护状态或目录改变都撤销整批，作者改动不回滚", () => {
  const cases = {
    命中正文: ([, , c]) => {
      c.body += "。";
    },
    未命中正文: ([, c]) => {
      c.body += "夜";
    },
    新增命中: ([, c]) => {
      c.body += "雾";
    },
    章名: ([, c]) => {
      c.title += "新";
    },
    卷名: ([, , c]) => {
      c.volume = "第二卷";
    },
    修改时间: ([, c]) => {
      c.edited = 10;
    },
    仅改排版: ([, , c]) => mark(c, paragraph(run(c.body, "italic"))),
    原地更新标记: ([, , c]) => {
      c.rich.content[0].content[0].marks[0].type = "italic";
    },
    重新生成: ([, , c]) => {
      c.workflowIncomplete = true;
    },
    未命中章进入工作流: ([, c], b) => {
      c.workflowId = "pending";
      b.workflow = { currentChapterId: c.workflowId, status: "running" };
    },
    交换顺序: (all) => all.reverse(),
    同文新章: (all) => {
      all[1] = structuredClone(all[1]);
    },
    新章: (all) => all.push(chapter(4)),
    删除未命中章: (all) => all.splice(1, 1),
  };
  for (const [label, change] of Object.entries(cases)) {
    const { b } = fixture("雾", "海", "雾雾");
    mark(b.chapters[2], paragraph(run("雾雾", "bold")));
    const result = searchMatches(b, "雾"),
      batch = prepareMatches(result, "雨");
    assert.equal(unchanged(result, b), true, label);
    assert.equal(unchanged(result, { ...b }), false, label);
    change(b.chapters, b);
    const changed = structuredClone(b);
    assert.equal(unchanged(result, b), false, label);
    assert.throws(
      () => applyMatches(batch, b, "全书替换前", 20),
      /范围已变化/,
      label,
    );
    assert.deepEqual(b, changed, label);
  }
});

test("全书按卷序检索交错的旧稿，换卷序后拒绝过期替换，单章不受其他卷影响", () => {
  const { b } = fixture("潮甲", "潮乙", "潮丙", "潮丁");
  const [a, beta, c, d] = b.chapters;
  a.volume = c.volume = "下卷";
  beta.volume = d.volume = "上卷";
  b.volumeNames = ["上卷", "空卷", "下卷"];
  const found = searchMatches(b, "潮");
  assert.deepEqual(
    found.groups.map((g) => g.chapter),
    [beta, d, a, c],
  );
  assert.equal(adjacentMatch(found, d, 0, 1).chapter, a);
  assert.equal(adjacentMatch(found, beta, 0, -1).chapter, c);
  const local = searchMatches(b, "潮", [a]);
  const previous = prepareMatches(found, "海");
  b.volumeNames.reverse();
  assert.equal(unchanged(found, b), false);
  assert.throws(() => applyMatches(previous, b, "换卷", 10), /范围已变化/);
  assert.deepEqual(
    b.chapters.map((r) => r.body),
    ["潮甲", "潮乙", "潮丙", "潮丁"],
  );
  assert.equal(unchanged(local, b, [a]), true);
  const batch = prepareMatches(searchMatches(b, "潮"), "海");
  assert.equal(applyMatches(batch, b, "换卷后", 10), 4);
  assert.deepEqual(
    b.chapters.map((r) => r.body),
    ["海甲", "海乙", "海丙", "海丁"],
  );
  assert.deepEqual(
    b.chapters.map((r) => r.history.length),
    [1, 1, 1, 1],
  );
});
test("单处和整章替换映射光标边界、跨匹配选区、删除及 UTF-16 长度差", () => {
  const mapped = (start, end, size) =>
    replacementRange({ start, end }, [1, 5, 9], 2, size);
  assert.deepEqual(mapped(5, 7, 3), { start: 9, end: 9 });
  assert.deepEqual(mapped(5, 7, 0), { start: 3, end: 3 });
  assert.deepEqual(mapped(5, 5, 3), { start: 6, end: 6 });
  assert.deepEqual(mapped(0, 8, 1), { start: 0, end: 6 });
  assert.deepEqual(mapped(12, 12, "🌊潮".length), { start: 15, end: 15 });
  assert.deepEqual(replacementRange({ start: 2, end: 2 }, [1], 2, 4), {
    start: 5,
    end: 5,
  });
});
