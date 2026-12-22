import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary, identify } from "../src/core/identity.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import { singleBook } from "../src/exchange/legacy.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  databaseStatements,
  prepareDatabase,
  verifyDatabase,
  readDatabase,
} from "../src/exchange/database.ts";

const key = "idb/chat.json";
const now = "2026-12-20T18:20:31.806Z";
const parse = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const row = (table, key) => table.records.find((r) => r.key === key);
const table = (bytes) => parse(unpack(bytes).files[key]);
const restore = (bytes) => importArchive(bytes, "妙笔测试").data;
function source(records, meta = {}) {
  const pkg = unpack(exportArchive(initial()));
  pkg.files[key] = new TextEncoder().encode(
    JSON.stringify(
      { db: "ew-local-ai-chat", store: "kv", keyPath: null, records, ...meta },
      null,
      2,
    ),
  );
  return pack(pkg);
}
function session(bookId = "1", id = -5, title = "人物顾问") {
  return { bookId, id, title, createTime: now, updateTime: now };
}
function history(id = -20) {
  return [
    { id, role: "user", content: "旧灯塔何时关闭？", createTime: now },
    {
      id: id - 1,
      role: "ai",
      content: "末班船离港之后。",
      createTime: now,
      steps: [
        { id: "read", label: "查阅章节", status: "done", detail: "已核对" },
      ],
      sources: [{ kind: "chapter", id: "1", label: "夜航" }],
    },
  ];
}

test("本地会话加载前核验作品身份，回收站和即将重编号的副本同样检查", () => {
  const chat = (bookId) => ({ ...session(bookId), messages: history() });
  for (const [local, declared] of [
    [1, "9999"],
    [1, "01"],
    [1, " 1"],
    [undefined, "1"],
    ["1", "1"],
    [0, "0"],
    [-1, "-1"],
  ]) {
    const data = initial();
    Object.assign(data.books[0], {
      localBookId: local,
      miaobi: [chat(declared)],
    });
    assert.throws(() => decode(JSON.stringify(data)), /妙笔会话与所属作品不符/);
  }
  for (const trash of [false, true]) {
    const data = initial();
    const copy = { ...structuredClone(data.books[0]), miaobi: [chat("2")] };
    if (trash) data.trash.push({ book: copy, position: 0 });
    else data.books.push(copy);
    // A wrong declaration matching the *next* ID cannot pass validation.
    const before = JSON.stringify(data);
    assert.throws(() => decode(before), /妙笔会话与所属作品不符/);
    assert.throws(() => identify(data), /妙笔会话与所属作品不符/);
    const target = initial();
    assert.throws(() => appendLibrary(target, data), /妙笔会话与所属作品不符/);
    assert.deepEqual(target, initial());
    assert.equal(JSON.stringify(data), before);
    copy.miaobi = [chat("1")];
    const good = decode(JSON.stringify(data));
    const remapped = trash ? good.trash[0].book : good.books[1];
    assert.equal(remapped.localBookId, 2);
    assert.equal(remapped.miaobi[0].bookId, "2");
    assert.deepEqual(remapped.miaobi[0].messages, history());
  }
});
async function database(bytes, inspect = () => {}) {
  const { tables, assets } = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    inspect(
      await query(
        "SELECT key,value FROM desktop_records WHERE namespace='ew-local-ai-chat/kv'",
      ),
    );
    return (await readDatabase(query, assets)).bytes;
  } finally {
    db.close();
  }
}

test("新建库按实际书号写入砚舟 ZIP 和 SQLite，单书不携带会话，内存不改号", async () => {
  const data = initial(),
    b = data.books[0];
  assert.equal(unpack(exportArchive(data)).files[key], undefined);
  Object.assign(b, {
    localBookId: 77,
    miaobi: [{ ...session("77"), messages: history() }],
  });
  data.lastBookId = 77;
  const before = structuredClone(data);
  const zip = exportArchive(data);
  assert.deepEqual(data, before);
  const pkg = unpack(zip);
  assert.equal(pkg.meta.counts.idb.chat, 1);
  assert.equal(pkg.lib.books[0].id, 1);
  const chat = table(zip);
  assert.equal(chat.db, "ew-local-ai-chat");
  assert.equal(chat.store, "kv");
  assert.equal(chat.keyPath, null);
  assert.deepEqual(row(chat, "sessions:1").value, [session()]);
  assert.deepEqual(row(chat, "messages:-5").value, history());
  for (const include of [true, false])
    assert.doesNotMatch(
      JSON.stringify(singleBook(b, include)),
      /旧灯塔|末班船|人物顾问|miaobi/,
    );
  const converted = await database(zip, (records) => {
    assert.equal(records.length, 2);
    assert.deepEqual(
      JSON.parse(records.find((r) => r.key === '"sessions:1"').value),
      [session()],
    );
    assert.deepEqual(
      JSON.parse(records.find((r) => r.key === '"messages:-5"').value),
      history(),
    );
  });
  for (const backup of [zip, converted]) {
    const data = decode(JSON.stringify(restore(backup)));
    assert.deepEqual(data.books[0].miaobi, [
      { ...session(), messages: history() },
    ]);
    assert.deepEqual(
      unpack(exportArchive(data, backup)).files[key],
      unpack(backup).files[key],
    );
  }
});

test("原包增量更新改名、消息删除和追加，并保留未识别记录、未知字段和缺失的消息键", async () => {
  const old = history();
  old[1].cost = { total: 210 };
  old[1].steps[0].future = "扩展";
  old[1].sources[0].page = 4;
  const unknown = { key: "later:1", value: { mode: "future" } };
  const initialRows = [
    {
      key: "sessions:1",
      value: [
        { ...session(), pin: true },
        session("1", 7, "旧会话"),
        session("1", 8, "空会话"),
      ],
      tag: "保留",
    },
    { key: "messages:-5", value: old },
    { key: "messages:7", value: history(-10) },
    unknown,
  ];
  const original = source(initialRows, { schema: 9 });
  const data = restore(original),
    b = data.books[0];
  assert.equal(b.miaobi.length, 3);
  assert.deepEqual(b.miaobi[0].messages, history());
  assert.deepEqual(b.miaobi[2].messages, []);
  assert.deepEqual(
    unpack(exportArchive(data, original)).files[key],
    unpack(original).files[key],
  );
  b.miaobi.splice(1, 1);
  b.miaobi[0].title = "灯塔";
  b.miaobi[0].messages.shift();
  const question = {
    id: 100,
    role: "user",
    content: "之后呢？",
    createTime: now,
  };
  b.miaobi[0].messages.push(question);
  b.miaobi.push({ ...session("1", -6, "新问题"), messages: history(-30) });
  const saved = exportArchive(data, original),
    result = table(saved);
  assert.equal(result.schema, 9);
  assert.equal(row(result, "sessions:1").tag, "保留");
  assert.deepEqual(row(result, "sessions:1").value[0], {
    ...session(),
    title: "灯塔",
    pin: true,
  });
  assert.deepEqual(row(result, "messages:-5").value, [old[1], question]);
  assert.deepEqual(row(result, "later:1"), unknown);
  assert.equal(row(result, "messages:7"), undefined);
  assert.equal(row(result, "messages:8"), undefined);
  assert.deepEqual(row(result, "messages:-6").value, history(-30));
  assert.deepEqual(table(original).records, initialRows);
  const round = await database(saved);
  assert.deepEqual(restore(round).books[0].miaobi, b.miaobi);
  const updated = restore(round);
  updated.books[0].miaobi = [];
  const cleared = table(exportArchive(updated, round));
  assert.deepEqual(row(cleared, "sessions:1").value, []);
  assert.equal(
    cleared.records.some((r) => r.key.startsWith("messages:")),
    false,
  );
  assert.deepEqual(row(cleared, "later:1"), unknown);
});

test("重复会话、错书、旧消息和孤立消息不挂进当前书，增删后仍保留", () => {
  const bad = [
    null,
    session("1", 21, "歧义"),
    session("2", 22, "错书"),
    session("1", 23, "旧格式"),
    session("1", 24, "重复消息"),
  ];
  const other = [
    { key: "sessions:2", value: [session("2", 21)] },
    { key: "messages:21", value: history(-30) },
    { key: "messages:22", value: history(-40) },
    {
      key: "messages:23",
      value: [{ id: 33, text: "旧消息", role: "assistant" }],
    },
    { key: "messages:24", value: [history(-50)[0], history(-50)[0]] },
    { key: "messages:25", value: history(-60) },
  ];
  const original = source([
    { key: "sessions:1", value: [...bad, session()] },
    { key: "messages:-5", value: history() },
    ...other,
  ]);
  const data = restore(original);
  assert.deepEqual(data.books[0].miaobi, [
    { ...session(), messages: history() },
  ]);
  data.books[0].miaobi = [
    { ...session("1", 25, "新会话"), messages: history(-60) },
  ];
  const saved = exportArchive(data, original),
    result = table(saved);
  assert.deepEqual(row(result, "sessions:1").value.slice(0, bad.length), bad);
  assert.equal(row(result, "messages:-5"), undefined);
  for (const r of other) assert.deepEqual(row(result, r.key), r);
  const next = restore(saved).books[0].miaobi;
  assert.equal(next.length, 1);
  assert.notEqual(next[0].id, 25);
  assert.notEqual(next[0].messages[0].id, -60);
  assert.equal(next[0].messages[0].content, history()[0].content);
});

test("不覆盖未投影的旧版会话，遇到不可安全追加的表或归属错配即停止", () => {
  const original = source([
    { key: "sessions:1", value: [session()] },
    { key: "messages:-5", value: history() },
  ]);
  const old = restore(original);
  delete old.books[0].archive.miaobiProjected;
  delete old.books[0].miaobi;
  assert.deepEqual(
    unpack(exportArchive(old, original)).files[key],
    unpack(original).files[key],
  );
  old.books[0].miaobi = [{ ...session("1", -99, "新增"), messages: [] }];
  assert.equal(restore(exportArchive(old, original)).books[0].miaobi.length, 2);
  old.books[0].miaobi[0].bookId = "44";
  assert.throws(() => exportArchive(old, original), /所属作品/);
  for (const src of [
    source([{ key: "sessions:1", value: { older: true } }]),
    source([{ key: "sessions:1", value: [session()] }], { db: "unregistered" }),
  ]) {
    const lib = restore(src);
    assert.equal(lib.books[0].miaobi, undefined);
    assert.deepEqual(
      unpack(exportArchive(lib, src)).files[key],
      unpack(src).files[key],
    );
    lib.books[0].miaobi = [{ ...session(), messages: [] }];
    assert.throws(() => exportArchive(lib, src), /无法安全更新/);
  }
});

test("复制书籍和跨批合并时，两个相同编号的会话和消息互不串书", () => {
  const a = initial(),
    b = initial();
  a.books[0].miaobi = [{ ...session(), messages: history() }];
  b.books[0].miaobi = [{ ...session("1", -5, "副本"), messages: history() }];
  b.books[0].miaobi[0].messages[0].content = "另一艘船";
  const separate = combineArchives([exportArchive(a), exportArchive(b)]);
  a.books.push({
    ...b.books[0],
    localBookId: 10,
    miaobi: [{ ...b.books[0].miaobi[0], bookId: "10" }],
  });
  a.lastBookId = 10;
  const same = exportArchive(a);
  for (const result of [restore(same), restore(separate)]) {
    const [x, y] = result.books.map((b) => b.miaobi[0]);
    assert.equal(
      new Set(
        result.books.flatMap((b) => b.miaobi[0].messages.map((m) => m.id)),
      ).size,
      4,
    );
    assert.notEqual(x.id, y.id);
    assert.equal(x.messages[0].content, "旧灯塔何时关闭？");
    assert.equal(y.messages[0].content, "另一艘船");
    assert.equal(y.bookId, String(result.books[1].localBookId));
  }
  assert.equal(a.books[1].miaobi[0].id, -5);
  assert.equal(a.books[1].miaobi[0].bookId, "10");
});

test("同一整库二次追加后独立操作，回写两份原始编号并合并，不修改源文件或扩展", async () => {
  const messages = history();
  messages[1].future = { chapterId: 1, bookId: "1", sessionId: -5 };
  const original = await database(
    source([
      { key: "sessions:1", value: [session()] },
      { key: "messages:-5", value: messages },
    ]),
  );
  const before = original.slice();
  const local = initial();
  appendLibrary(local, restore(original));
  appendLibrary(local, restore(original));
  const data = decode(JSON.stringify(local));
  const [, a, b] = data.books;
  assert.notEqual(a.archive.batch, b.archive.batch);
  assert.notEqual(a.localBookId, b.localBookId);
  for (const entry of [a, b])
    assert.equal(entry.miaobi[0].bookId, String(entry.localBookId));
  b.miaobi[0].title = "副本";
  b.miaobi[0].messages.shift();
  const copies = [1, 2].map((index) =>
    exportArchive({ ...data, index }, original),
  );
  const [left, right] = copies.map(table);
  assert.deepEqual(row(left, "sessions:1").value, [session()]);
  assert.deepEqual(row(left, "messages:-5").value, messages);
  assert.deepEqual(row(right, "sessions:1").value, [session("1", -5, "副本")]);
  assert.deepEqual(row(right, "messages:-5").value, [messages[1]]);
  const saved = copies.map((bytes) => bytes.slice());
  const combined = await database(combineArchives(copies));
  const [first, second] = restore(combined).books.map((b) => b.miaobi[0]);
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.messages[1].id, second.messages[0].id);
  assert.deepEqual(
    row(table(combined), "messages:" + second.id).value[0].future,
    messages[1].future,
  );
  assert.deepEqual(second.messages[0].sources, messages[1].sources);
  assert.deepEqual(original, before);
  assert.deepEqual(copies, saved);
});

test("合并改号不能令无主会话或归属冲突的消息变成别本书的有效会话", () => {
  const ordinary = exportArchive(initial());
  const orphan = source([
    { key: "sessions:2", value: [session("2")] },
    { key: "messages:-5", value: history() },
  ]);
  const mismatch = source([
    { key: "sessions:1", value: [session("2")] },
    { key: "messages:-5", value: history() },
  ]);
  for (const b of [orphan, mismatch])
    assert.equal(restore(b).books[0].miaobi, undefined);
  const before = orphan.slice();
  for (const pair of [
    [orphan, ordinary],
    [ordinary, orphan],
    [ordinary, mismatch],
  ]) {
    assert.throws(() => combineArchives(pair), /妙笔会话.*所属作品/);
  }
  assert.deepEqual(orphan, before);
});
