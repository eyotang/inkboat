import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { branch, piFile, piResume, linkTurn } from "../src/core/piHistory.ts";
import {
  piHistoryStore,
  PiFileConflict,
} from "../src/persistence/piHistory.ts";
function seed(count) {
  const lib = initial(),
    rows = lib.books[0].runs;
  function add(n, parent) {
    rows.unshift({
      task: "写作对话",
      turn: { thread: "1", question: "提问" + n },
      time: 1700000000000 + n,
      model: "test-only",
      output: "回复" + n,
      applied: false,
      inputTokens: 1,
      outputTokens: 2,
    });
    linkTurn(rows, parent, ["read_memory", "read_chapter"], () =>
      crypto.randomUUID(),
    );
    return rows[0];
  }
  for (let i = 1; i <= count; i++) add(i);
  return { rows, lib, add };
}

test("v3 文件保留分支拓扑，送给 Pi 的窗口只含所选分支最近六轮", () => {
  const { rows, lib, add } = seed(10);
  const prior = rows[0];
  const other = add(11, rows[2].pi.id);
  const { raw } = piFile(rows, 1);
  const entries = raw
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(entries[0].version, 3);
  assert.equal(entries[1].customType, "yichuang-book");
  assert.equal(entries[1].data.id, "1");
  assert.equal(entries.at(-3).parentId, rows[3].pi.id);
  assert.equal(branch(rows).length, 9);
  assert.equal(branch(rows, prior.pi.id).length, 10);
  const window = piResume(raw, rows);
  assert.equal(window.history.length, 12);
  assert.equal(window.history[0].content, "提问4");
  assert.equal(window.history.at(-1).content, "回复11");
  assert(!window.jsonl.includes("回复10"));
  assert(!window.jsonl.includes("test-only"));
  assert.equal(window.leaf, other.pi.id);
  assert.deepEqual(decode(JSON.stringify(lib)).books[0].runs, rows);
});

test("预留作者决定，候选和正文引用不能随重开回传，修订候选不改变原有会话行", () => {
  const { rows } = seed(3);
  rows[1].turn.newChapter = { title: "海边" };
  rows[1].output = "候选未采用";
  rows[0].turn.decisions = ["人物不要出海"];
  rows[0].turn.paused = true;
  const { raw } = piFile(rows, 1);
  rows[1].turn.draftEdit = { initialQuestion: rows[1].turn.question };
  rows[1].turn.question = "新版请求";
  rows[1].output = "新版候选";
  assert.equal(piFile(rows, 1).raw, raw);
  const { jsonl, history } = piResume(raw, rows);
  assert(!raw.includes("未采用"));
  assert(!jsonl.includes("提问2"));
  assert.equal(history.at(-1).role, "user");
  assert.match(history.at(-1).content, /人物不要出海/);
  assert(!jsonl.includes("回复3"));
});

test("拒绝跨会话、循环、混入回收项目、非法 ID 和断链", () => {
  for (const damage of [
    ([r]) => (r.pi.session = "../session"),
    ([r]) => (r.pi.parent = r.pi.id),
    ([r]) => (r.pi.parent = "a".repeat(24)),
    ([r]) => (r.turn.thread = "other"),
    ([r]) => (r.turn.removed = true),
    ([r]) => delete r.pi,
    ([r]) => (r.pi.tools = ["\n伪造工具"]),
    ([r, o]) => (r.pi.id = o.pi.id),
  ]) {
    const { rows, lib } = seed(3);
    damage(rows);
    assert.throws(() => decode(JSON.stringify(lib)), /Pi 对话/);
  }
});

test("从相同备份追加作品时重新绑定文件，并保留分支关系", () => {
  const { lib, rows } = seed(3);
  const incoming = decode(JSON.stringify(lib));
  appendLibrary(lib, incoming);
  const copies = lib.books[1].runs;
  assert.notEqual(rows[0].pi.session, copies[0].pi.session);
  assert.equal(new Set(copies.map((r) => r.pi.session)).size, 1);
  assert.equal(branch(copies).length, 3);
  assert.deepEqual(
    branch(rows).map((r) => r.pi.parent),
    branch(copies).map((r) => r.pi.parent),
  );
});

test("会话文件只恢复完整前缀，遇到损坏、不同来源和回读变更时停止", async () => {
  const { rows, add } = seed(1);
  let raw = null,
    writes = 0,
    mutate = false;
  const store = piHistoryStore({
    dataDir: "/sample",
    async ensureDirectory(folder) {
      assert.equal(folder, "/sample/pi-agent/sessions");
    },
    async readText() {
      if (raw === null) throw Object.assign(Error(), { code: "ENOENT" });
      return raw;
    },
    async atomic(path, value) {
      writes++;
      raw = mutate ? "变更" : value;
      assert.match(path, /^\/sample\/pi-agent\/sessions\/[0-9a-f-]+\.jsonl$/);
    },
  });
  const first = piFile(rows, 1);
  add(2);
  const second = piFile(rows, 1);
  await Promise.all([store.sync(first), store.sync(second)]);
  assert.equal(raw, second.raw);
  await store.sync(second);
  assert.equal(writes, 2);
  await assert.rejects(store.sync(first), PiFileConflict);
  for (const corrupted of [
    first.raw.slice(0, -5),
    "{}\n",
    piFile(rows, 3).raw,
  ]) {
    raw = corrupted;
    await assert.rejects(store.sync(second), PiFileConflict);
    assert.equal(raw, corrupted);
  }
  assert.equal(writes, 2);
  raw = null;
  mutate = true;
  await assert.rejects(store.sync(second), /回读/);
  await assert.rejects(store.sync({ ...second, session: "../escape" }));
  assert.equal(writes, 3);
});
test("书库和回收站不能共享同一个会话文件标识", () => {
  const { lib } = seed(2);
  const copy = structuredClone(lib.books[0]);
  copy.localBookId = 7;
  lib.books.push(copy);
  assert.throws(() => decode(JSON.stringify(lib)), /Pi 对话/);
  lib.books.pop();
  lib.trash.push({ book: copy, position: 0 });
  assert.throws(() => decode(JSON.stringify(lib)), /Pi 对话/);
});
