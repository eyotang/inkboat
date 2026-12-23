import { test, expect, open } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { linkTurn, piFile } from "../../src/core/piHistory";
function setup() {
  const lib = initial();
  lib.books.push({ ...book(2), localBookId: 2 });
  lib.lastBookId = 2;
  const storage: Record<string, string> = {};
  const keys: string[] = [];
  for (const [i, owner] of lib.books.entries()) {
    owner.chapters[0].body = "已采用的正文";
    for (let n = 1; n <= 3; n++) {
      const id = String(n);
      const run = {
        task: "写作对话" as const,
        turn: { thread: id, question: "提问" + (i + 1) + n, removed: n < 3 },
        time: 1700000000000 + n,
        model: "fixture",
        output: "回复" + n,
        applied: false,
        inputTokens: 0,
        outputTokens: 0,
      };
      const rows = [run];
      linkTurn(rows, undefined, [], () => crypto.randomUUID());
      owner.runs.unshift(run);
      const { session, raw } = piFile(rows, owner.localBookId);
      keys.push("pi.session." + session);
      storage[keys.at(-1)!] = raw;
    }
  }
  storage["library.v1"] = storage["library.v1.backup"] = JSON.stringify(lib);
  return { storage, keys };
}
async function trash(storage: Record<string, string>) {
  const a = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    storage,
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("回收站");
  await a.press("管理回收站");
  return a;
}
test("回收站取消、删除、清空和重开只影响当前作品的回收项", async () => {
  const { storage, keys } = setup();
  const a = await trash(storage);
  await a.press("彻底删除 · 提问11");
  await a.press("取消删除对话");
  expect(a.storage()[keys[0]]).toBe(storage[keys[0]]);
  await a.press("彻底删除 · 提问11");
  await a.press("确认彻底删除");
  await a.waitFor("已彻底删除所选对话");
  const saved = a.storage();
  expect(saved[keys[0]] === undefined).toBe(true);
  expect(saved[keys[1]]).toBe(storage[keys[1]]);
  expect(JSON.parse(saved["library.v1"]).books[0].runs.length).toBe(2);
  const next = await trash(saved);
  expect(next.shows("恢复对话 · 提问11")).toBe(false);
  await next.press("清空回收站");
  await next.press("确认彻底删除");
  await next.waitFor("已彻底删除所选对话");
  const all = next.storage();
  expect(all[keys[1]] === undefined).toBe(true);
  for (const key of keys.slice(2)) expect(all[key]).toBe(storage[key]);
  const lib = JSON.parse(all["library.v1"]);
  expect(lib.books[0].chapters[0].body).toBe("已采用的正文");
  expect(lib.books[0].runs.length).toBe(1);
  expect(lib.books[1].runs.length).toBe(3);
  expect(all["library.v1"]).toBe(all["library.v1.backup"]);
  expect(next.requests().length).toBe(0);
});
test("回收站遇到外部变更会拒绝删除", async () => {
  const { storage, keys } = setup();
  storage[keys[0]] += "外部修改";
  const a = await trash(storage);
  await a.press("彻底删除 · 提问11");
  await a.press("确认彻底删除");
  await a.waitFor("未完成删除，请检查保存状态和会话文件后重试");
  expect(a.storage()[keys[0]]).toBe(storage[keys[0]]);
  expect(a.storage()["library.v1"]).toBe(storage["library.v1"]);
});
