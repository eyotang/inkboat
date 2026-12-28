import { open, test, expect } from "nsh/test";
import { initial, book, decode, emptyShelf } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
const opts = {
  platform: "macos" as const,
  width: 1512,
  height: 875,
  network: {},
};
async function home(lib?: ReturnType<typeof initial>) {
  const raw = lib ? JSON.stringify(lib) : "";
  const a = await open("../../App.tsx", {
    ...opts,
    storage: raw ? { "library.v1": raw, "library.v1.backup": raw } : {},
  });
  await a.waitFor(raw ? "已保存" : "尚未写入");
  await a.waitFor("id:homeNote");
  return a;
}
type App = Awaited<ReturnType<typeof home>>;
const field = "id:homeNote";
async function saved(a: App) {
  await a.wait(430);
  const disk = a.storage();
  expect(disk["library.v1.backup"]).toBe(disk["library.v1"]);
  return decode(disk["library.v1"]);
}
test("空书架明确提示保存到本书，失焦后产生私有作品，按加号在原处新建，放弃空白或仅标签还原", async () => {
  const a = await home();
  expect(a.texts().some(t=>t.includes("保存将创建"))).toBe(true);
  await a.type(field, "#航线");
  await a.waitFor("暂无历史标签，回车创建");
  await a.keyboard.press("enter");
  expect(a.value(field)).toBe("#航线 ");
  await a.type(field, "雾里传来两声汽笛。");
  await a.keyboard.press("tab");
  await a.waitFor("最近更新 刚刚");
  const notice = a.layout("id:quickNoteNotice")!;
  expect(notice.y).toBe(16);
  expect(Math.abs(notice.x + notice.width / 2 - opts.width / 2) < 1).toBe(true);
  const lib = await saved(a);
  expect(emptyShelf(lib)).toBe(false);
  expect(lib.inspirations.length).toBe(0);
  expect(lib.books[0].cards[0].content).toBe("#航线 雾里传来两声汽笛。");
  await a.press("id:addNote");
  expect(a.value(field)).toBe("");
  expect(a.shows("id:noteUpdated")).toBe(false);
  await a.type(field, "#灯塔");
  await a.keyboard.press("tab");
  expect(a.value(field)).toBe(lib.books[0].cards[0].content);
  await a.press("id:addNote");
  await a.type(field, "第二条 #风向 北风");
  await a.press("id:quick-灵感速记");
  await a.waitFor("全部 · 2");
  expect(a.shows("#风向 第二条 北风")).toBe(true);
  const again = await saved(a);
  expect(emptyShelf(again)).toBe(false);
  const b = await home(again);
  expect(b.value(field)).toBe("#风向 第二条 北风");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("仅从本书按最近修改取一条，支持方向键、回车、鼠标补全和本书同步", async () => {
  const lib = initial(),
    other = { ...book(2), localBookId: 2 };
  lib.books.push(other);
  lib.index = 1;
  lib.books[0].cards.push({ ...newInspiration("#私有 别书"), sparkUpdated: Date.now()+99999 });
  other.jot = "#灯塔 远行";
  other.cards.push({
    ...newInspiration(other.jot),
    syncJot: true,
    title: "保留原题",
    sparkUpdated: Date.now(),
  });
  lib.inspirations.push(
    { ...newInspiration("#航线 航海"), pinned: true, sparkUpdated: 22 },
    { ...newInspiration("#秘密 废稿"), removed: true },
  );
  const a = await home(lib);
  expect(a.value(field)).toBe(other.jot);
  await a.clear(field);
  await a.type(field, "#");
  await a.waitFor("回车确认");
  expect(a.shows("role:button[补全标签秘密]")).toBe(false);
  await a.keyboard.press("down");
  await a.keyboard.press("enter");
  expect(a.value(field)).toBe("#航线 ");
  await a.type(field, "一封信");
  await a.keyboard.press("tab");
  const stored = await saved(a);
  expect(stored.books[1].cards[0].title).toBe("保留原题");
  expect(stored.books[1].jot).toBe("#航线 一封信");
  expect(stored.books[0].jot).toBe("");
  expect(stored.inspirations.length).toBe(2);
  await a.clear(field);
  await a.type(field, "#");
  await a.press("role:button[补全标签航线]");
  expect(a.value(field)).toBe("#航线 ");
  await a.type(field, "归来");
  await a.press("id:noteLibrary");
  await a.waitFor("#航线 归来");
  expect((await saved(a)).books[1].jot).toBe("#航线 归来");
});
test("首页速记与写作侧栏同一条便签，保存不复制到全库，移至废稿后首页只取有效项", async () => {
  const a = await home(initial());
  await a.type(field, "远方的山");
  await a.press("继续写作");
  await a.press("id:rail-灵感");
  await a.waitFor("id:note-0");
  expect(a.value("id:note-0")).toBe("远方的山");
  await a.type("id:note-0", " #沿海  船笛");
  await a.press("id:writingPanelClose");
  await a.press("书架");
  await a.waitFor(field);
  expect(a.value(field)).toBe("#沿海 远方的山 船笛");
  await a.press("id:noteLibrary");
  await a.press("移至废稿");
  await a.press("返回首页");
  await a.waitFor(field);
  expect(a.value(field)).toBe("");
  const stored = await saved(a);
  expect(stored.books[0].cards[0].removed).toBe(true);
  expect(stored.inspirations).toEqual([]);
  expect(a.requests().length).toBe(0);
});
test("中文组词期间不建空白条目，正常关窗前提交速记", async () => {
  const a = await home();
  await a.type(field, "风向");
  await a.compose(field, "shang");
  await a.press("id:addNote");
  expect(a.value(field)).toContain("风向");
  await a.compose(field, "");
  await a.type(field, "转了");
  await a.window("main").pressClose();
  await a.wait(600);
  expect(a.windowIds().length).toBe(0);
  expect(decode(a.storage()["library.v1"]).books[0].cards[0].content).toBe(
    "风向转了",
  );
});

test("清空还原原文，连续打字到 300 字，退出候选后回车可以换行", async () => {
  const lib = initial();
  lib.books[0].cards.push(newInspiration("旧便签"));
  const a = await home(lib);
  await a.clear(field);
  await a.keyboard.press("tab");
  expect(a.value(field)).toBe("旧便签");
  await a.press("id:addNote");
  await a.type(field, "#");
  await a.keyboard.press("escape");
  expect(a.shows("id:noteTagMenu")).toBe(false);
  await a.keyboard.press("enter");
  await a.keyboard.press("x");
  expect(a.value(field)).toBe("#\nx");
  await a.clear(field);
  await a.type(field, "雨".repeat(303));
  expect(a.value(field)).toBe("雨".repeat(300));
  await a.keyboard.press("tab");
  expect((await saved(a)).books[0].cards.map((n) => n.content)).toEqual([
    "旧便签",
    "雨".repeat(300),
  ]);
});
