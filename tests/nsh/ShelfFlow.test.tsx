import { open, test, expect } from "nsh/test";
import { initial, book, chapter, type Library } from "../../src/core/library";
import { recycle, bringBack } from "../../src/core/catalog";

function pair() {
  const lib = initial();
  lib.books[0].name = "深海";
  lib.books[0].chapters[0].body = "原作。";
  const other = { ...book(2), localBookId: 2, name: "深海", notes: "北岛" };
  other.chapters[0].body = "续集。";
  other.chapters.push({
    ...chapter(2),
    title: "返港",
    body: "走出灯塔。迎接海风。",
  });
  lib.books.push(other);
  lib.lastBookId = 2;
  return lib;
}
async function shelf(lib: Library, history?: string) {
  const raw = JSON.stringify(lib);
  const a = await open("./ListenProbe.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    clock: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      ...(history ? { "listening.lastBook.v1": history } : {}),
    },
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.waitFor("id:worksScroll");
  return a;
}
async function visit() {
  const a = await shelf(pair());
  await a.type("id:findBooks", "北岛");
  await a.waitFor("找到 1 部作品");
  await a.press("更多 ···");
  await a.press("text:听书 >> nth=1");
  await a.waitFor("从头朗读本章");
  await a.waitFor("续集。");
  return a;
}
test("作品更多菜单直接进听书，零进度也能继续，同名书不串读", async () => {
  const a = await visit();
  await a.press("书架");
  await a.wait(550);
  const history = a.storage()["listening.lastBook.v1"];
  expect(JSON.parse(history).book).toBe(2);
  expect(/深海|续集|第1章/.test(history)).toBe(false);
  const b = await shelf(pair(), history);
  await b.press("继续听");
  await b.waitFor("续集。");
  await b.waitFor("从头朗读本章");
  expect(b.requests().length).toBe(0);
});
test("另一本在编辑，章节调序后继续上次的句子，入回收站隐藏、恢复后找回", async () => {
  const a = await visit();
  await a.press("目录");
  await a.press("id:listenChapter1");
  await a.waitFor("走出灯塔。");
  await a.press("下一句");
  await a.waitFor("2 / 3");
  await a.press("下一句");
  await a.waitFor("3 / 3");
  await a.press("书架");
  await a.wait(700);
  const history = a.storage()["listening.lastBook.v1"];
  expect(JSON.parse(history).index).toBe(1);
  const lib: Library = JSON.parse(a.storage()["library.v1"]);
  lib.index = 0;
  lib.books[1].chapters.reverse();
  lib.books[1].index = 1;
  recycle(lib, lib.books[1]);
  const b = await shelf(lib, history);
  expect(!!b.layout("继续听")).toBe(false);
  bringBack(lib, 0);
  lib.index = 0;
  const c = await shelf(lib, history);
  await c.press("继续听");
  await c.waitFor("迎接海风。");
  await c.waitFor("3 / 3");
  await c.wait(550);
  expect(JSON.parse(c.storage()["library.v1"]).index).toBe(1);
  expect(JSON.parse(c.storage()["listening.lastBook.v1"]).index).toBe(0);
  expect(c.requests().length).toBe(0);
});
test("损坏的听书记录不应阻断书架，也不应跳到碰巧同编号的新书", async () => {
  for (const raw of [
    "{",
    JSON.stringify({ book: 2, index: 0, chapter: "", created: 42 }),
  ]) {
    const a = await shelf(pair(), raw);
    expect(!!a.layout("继续听")).toBe(false);
    await a.waitFor("找到 2 部作品");
  }
});
test("长书架自动续显，搜索和列表切换复位滚动，工具栏与分组位置不变", async () => {
  const lib = initial();
  lib.books = Array.from({ length: 49 }, (_, i) => ({
    ...book(i + 1),
    name: "卷" + (i + 1),
    localBookId: i + 1,
  }));
  lib.lastBookId = 49;
  const a = await shelf(lib);
  await a.waitFor("找到 49 部作品");
  const toolbar = a.layout("id:worksToolbar")!.y,
    groups = a.layout("id:groupPanel")!.y;
  const first = a.layout("id:work-49")!.y;
  expect(!!a.layout("id:work-1")).toBe(false);
  for (let i = 0; i < 3; i++) {
    await a.scroll("id:worksScroll", 9000);
    await a.wait(70);
  }
  expect(a.layout("id:work-1")?.clipped).toBe(false);
  expect(a.layout("id:worksToolbar")?.y).toBe(toolbar);
  expect(a.layout("id:groupPanel")?.y).toBe(groups);
  await a.type("id:findBooks", "卷38");
  await a.waitFor("找到 1 部作品");
  expect(a.layout("id:work-38")?.y).toBe(first);
  await a.press("清空搜索");
  await a.scroll("id:worksScroll", 540);
  await a.press("列表查看");
  expect(a.layout("id:work-49")?.y).toBe(first);
  expect(a.layout("id:cover-list-49")?.width).toBe(124);
});
