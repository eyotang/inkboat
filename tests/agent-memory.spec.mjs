import test from "node:test";
import assert from "node:assert/strict";
import { initial, book, chapter, decode } from "../src/core/library.ts";
import {
  applyMemory,
  memoryChange,
  memoryItems,
} from "../src/core/agentMemory.ts";
import { parseCall, executeBookTool } from "../src/core/bookTools.ts";
import { exportBookJson } from "../src/exchange/bookTransfer.ts";

function fixture() {
  const data = initial();
  const owner = data.books[0];
  owner.name = "同名";
  const other = { ...book(2), localBookId: 2, name: "同名" };
  data.books.push(other);
  owner.agentContext = {
    记忆: "旧记忆\n看海",
    故事状态: "船在海上",
    技能指令: "不随记忆发送",
  };
  function save(args, observed, session, book = owner) {
    const change = memoryChange(data, book, args, false, observed);
    return applyMemory(data, book, change, () => crypto.randomUUID(), session);
  }
  function read(query = "") {
    const result = executeBookTool(
      owner,
      [],
      parseCall("a", "read_memory", { query }),
      0,
      "t",
      data.authorMemories,
    );
    return JSON.parse(result);
  }
  return { data, owner, other, save, read };
}

test("单书导出不包含长期记忆、确认会话、章节绑定或旧手填内容", () => {
  const { owner, save } = fixture();
  save({ scope: "author", content: "作者专属偏好" });
  save(
    { scope: "book", content: "当前书专属记忆", afterChapterId: "1" },
    undefined,
    "本机会话",
  );
  const raw = exportBookJson(owner);
  assert.doesNotMatch(
    raw,
    /作者专属偏好|当前书专属记忆|本机会话|旧记忆|memoryKey|agentContext|memories/,
  );
  assert.equal(raw.includes(owner.chapters[0].memoryKey), false);
});
test("read_memory 保留旧手填记忆，仅含作者与当前书，过滤额外字段和会话 ID", () => {
  const empty = executeBookTool(book(1), [], parseCall("a", "read_memory", {}));
  assert.deepEqual(JSON.parse(empty), {
    记忆: "",
    故事状态: "",
    items: [],
    total: 0,
    omitted: 0,
  });
  const { data, owner, other, save, read } = fixture();
  assert.deepEqual(read("海"), { 记忆: "看海", 故事状态: "船在海上" });
  save(
    { scope: "author", content: "  海上用 ABC 号灯  " },
    undefined,
    "private-id",
  );
  save({ scope: "book", content: "夜航看星" });
  save(
    { scope: "book", content: "同名作品的海水" },
    undefined,
    undefined,
    other,
  );
  owner.memories[0].secret = "不随记忆发送";
  const result = read();
  assert.equal(result.total, 2);
  assert.equal(result.omitted, 0);
  assert.deepEqual(result.items.map((m) => m.bookId).sort(), ["", "1"]);
  assert.equal(read("abc").items[0].content, "海上用 ABC 号灯");
  assert.equal(read("abc").items[0].source, "confirmed");
  assert.equal(read("无结果").total, 0);
  assert.doesNotMatch(
    JSON.stringify(result),
    /同名作品的海水|不随记忆发送|private-id/,
  );
  const copy = decode(JSON.stringify(data));
  assert.equal(copy.authorMemories[0].sessionId, "private-id");
  assert.equal(copy.books[1].memories.length, 1);
  assert.equal(copy.books[0].agentContext.记忆, "旧记忆\n看海");
});
test("修改或删除必须先读取，一次确认限定书籍、范围与修订，旧预览不能覆盖新内容", () => {
  const { data, owner, other, save, read } = fixture();
  const { id } = save({ scope: "book", content: "船长在岸上" });
  const observed = read("船长").items;
  const args = { scope: "book", content: "船长在船上", id };
  assert.throws(() => save(args), /读取/);
  assert.throws(() => save({ ...args, scope: "author" }, observed), /范围/);
  assert.throws(() => save(args, observed, undefined, other), /读取/);
  assert.throws(() => memoryChange(data, owner, { id }, true, []), /读取/);
  const remove = memoryChange(data, owner, { id }, true, observed);
  save(args, observed, "thread");
  assert.equal(owner.memories[0].revision, 2);
  assert.throws(
    () => applyMemory(data, owner, remove, () => crypto.randomUUID()),
    /已改变/,
  );
  assert.throws(() => save(args, observed), /读取/);
  const confirmed = memoryChange(data, owner, { id }, true, read().items);
  assert.deepEqual(
    applyMemory(data, owner, confirmed, () => crypto.randomUUID()),
    { deleted: true, id },
  );
  assert.equal(owner.memories.length, 0);
  assert.equal(owner.runs.length, 0);
});
test("章节更正跟随章节移动，删除章节后不能误绑同号新章", () => {
  const { data, owner, save, read } = fixture();
  const args = { scope: "book", content: "青竹知道旧事", afterChapterId: "1" };
  assert.throws(() => save({ ...args, afterChapterId: "2" }), /不属于/);
  const { id } = save(args);
  owner.chapters.unshift(chapter(2));
  assert.equal(read().items[0].afterChapterId, "2");
  const change = { scope: "book", content: "青竹尚未知情", id };
  save(change, read().items);
  assert.equal(read().items[0].afterChapterTitle, "第1章");
  const copy = decode(JSON.stringify(data));
  assert.equal(memoryItems(copy.books[0], [], "").items[0].afterChapterId, "2");
  owner.chapters.splice(1, 1, chapter(1));
  assert.equal(read().items[0].missingChapter, true);
  assert.equal(read().items[0].afterChapterId, undefined);
  assert.throws(() => save(change, read().items), /不属于/);
  const remove = memoryChange(data, owner, { id }, true, read().items);
  applyMemory(data, owner, remove, () => crypto.randomUUID());
  assert.equal(owner.memories.length, 0);
});
test("100 条、每条 1200 个 Unicode 字符、命中总计及 18000 字读取上限", () => {
  const { save, read } = fixture();
  for (let i = 0; i < 100; i++)
    save({ scope: "author", content: "🌙".repeat(1200) });
  assert.equal(read().total, 100);
  assert.equal(read().items.length, 15);
  assert.equal(read().omitted, 85);
  assert.throws(() => save({ scope: "author", content: "新记忆" }), /100/);
  save({ scope: "book", content: "作品记忆" });
  assert.equal(read("作品").total, 1);
  const item = read("🌙").items[0];
  save({ scope: "author", content: "可修改", id: item.id }, [item]);
  assert.equal(read("可修改").items[0].revision, 2);
});
test("拒绝空内容、跨书参数、伪造确认及未审核的直接工具写入", () => {
  const { owner, save, data } = fixture();
  const valid = { scope: "author", content: "慢慢写" };
  for (const args of [
    { scope: "other" },
    { content: "  " },
    { content: "字".repeat(1201) },
    { content: 0 },
    { id: "other" },
    { revision: 1 },
    { prepare: true },
    { bookId: "2" },
    { sessionId: "thread" },
    { afterChapterId: "2" },
    { scope: "book", afterChapterId: "01" },
    { knowledge: { characterId: "x", factId: "y", known: true } },
  ]) {
    assert.throws(() =>
      parseCall("a", "remember_memory", { ...valid, ...args }),
    );
  }
  assert.throws(
    () => executeBookTool(owner, [], parseCall("a", "remember_memory", valid)),
    /确认/,
  );
  const { id } = save(valid);
  assert.throws(
    () => executeBookTool(owner, [], parseCall("b", "forget_memory", { id })),
    /确认/,
  );
  assert.throws(() => parseCall("c", "forget_memory", { id, scope: "author" }));
  assert.equal(data.authorMemories.length, 1);
  assert.equal(owner.memories, undefined);
});
test("旧库无需记忆字段，校验修订、范围、标识和章节绑定冲突", () => {
  const { data, owner, save } = fixture();
  assert.equal(decode(JSON.stringify(data)).books[0].memories, undefined);
  save({ scope: "book", content: "钟响", afterChapterId: "1" });
  const original = owner.memories[0];
  for (const change of [
    { id: "" },
    { content: "" },
    { scope: "author" },
    { revision: 0 },
    { source: "unconfirmed" },
    { afterChapterKey: "bad" },
  ]) {
    owner.memories = [{ ...original, ...change }];
    assert.throws(() => decode(JSON.stringify(data)));
  }
  owner.memories = [original, original];
  assert.throws(() => decode(JSON.stringify(data)));
  owner.memories = [original];
  owner.chapters.push({
    ...chapter(2),
    memoryKey: owner.chapters[0].memoryKey,
  });
  assert.throws(() => decode(JSON.stringify(data)), /记忆绑定章节/);
});
