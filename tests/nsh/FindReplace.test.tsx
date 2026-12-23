import { test, open, expect } from "nsh/test";
import { editingBook } from "../editingBook";
const base = {
  width: 1512,
  height: 875,
  platform: "macos" as const,
  network: {},
};
const book = editingBook().books[0],
  original = book.chapters[0].body;
async function launch(data = editingBook()) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...base,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
async function find(a: App) {
  await a.keyboard.press("mod+f");
  await a.waitFor("id:find");
  await a.type("id:find", "沈川");
  await a.waitFor("1/4");
}
const saved = (a: App) =>
  JSON.parse(a.storage()["library.v1"]).books[0] as typeof book;
test("多段原稿有缩进，查找独立于目录，拖动和窗口缩放后仍可关闭，无查找标记落盘", async () => {
  const a = await launch();
  expect(a.shows("id:formattedDraft")).toBe(true);
  await a.type("id:bookSearch", "迷雾");
  await find(a);
  expect(a.value("id:bookSearch")).toBe("迷雾");
  expect(a.value("id:draft")).toBe(original);
  await a.wait(100);
  const before = a.layout("id:findPanel")!;
  expect(before.width).toBe(480);
  await a.drag("id:findHandle", { x: -134, y: 65 });
  const after = a.layout("id:findPanel")!;
  expect(Math.abs(after.x - before.x + 134) < 2).toBe(true);
  expect(Math.abs(after.y - before.y - 65) < 2).toBe(true);
  await a.setViewport(490, 595);
  const resized = a.layout("id:findPanel")!;
  expect(
    resized.x >= 9 &&
      resized.x + resized.width <= 481 &&
      resized.y + resized.height <= 586,
  ).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("id:findPanel")).toBe(false);
  await a.wait(425);
  expect(saved(a).chapters[0].formatted).toBe(null);
  expect(saved(a).chapters[0].history).toEqual([]);
  expect(a.requests().length).toBe(0);
});
test("全书结果跟随原章序循环、点击跳章后返回本章，删除仅作用于当前匹配", async () => {
  const a = await launch();
  await find(a);
  await a.press("搜索全书");
  await a.waitFor("全书正文 · 4 章 · 7 处");
  await a.press("上一个匹配");
  await a.waitFor("7/7");
  expect(a.value("id:draft")).toBe(book.chapters[4].body);
  await a.press("下一个匹配");
  await a.waitFor("1/7");
  expect(a.value("id:draft")).toBe(original);
  await a.press("id:findChapter-1");
  await a.waitFor("5/7");
  expect(a.value("id:draft")).toBe(book.chapters[1].body);
  await a.press("上一个匹配");
  await a.waitFor("4/7");
  const title = a.layout("id:chapterTitle");
  await a.press("返回本章");
  await a.waitFor("4/4");
  expect(a.shows("清除选择")).toBe(false);
  expect(a.layout("id:chapterTitle")).toEqual(title);
  await a.press("替换当前匹配");
  const end = original.lastIndexOf("沈川");
  expect(a.value("id:draft")).toBe(
    original.slice(0, end) + original.slice(end + 2),
  );
  await a.waitFor("3/3");
  await a.wait(500);
  const ch = saved(a).chapters;
  expect(ch[0].history[0]).toBe(original);
  expect(ch[0].versionMeta?.[0]?.remark).toBe("单处替换前");
  expect(ch[1].body).toBe(book.chapters[1].body);
});
test("全书替换取消、确认、持久化与单章回滚，资料名和未命中章节不变", async () => {
  const a = await launch();
  await find(a);
  await a.type("id:replacement", "沈青");
  await a.press("全书替换");
  await a.waitFor("确认全书替换");
  expect(a.texts().join("").includes("4 个章节中替换 7 处")).toBe(true);
  await a.press("取消");
  expect(a.value("id:draft")).toBe(original);
  expect(saved(a).chapters.every((c) => !c.history.length)).toBe(true);
  await a.press("全书替换");
  await a.waitFor("id:findConfirm");
  await a.press("id:findConfirm");
  await a.waitFor("已替换 4 章，共 7 处。原文可在章节历史中恢复。");
  const updated = saved(a);
  for (let i = 0; i < 5; i++) {
    const old = book.chapters[i].body,
      c = updated.chapters[i];
    expect(c.body).toBe(old.replaceAll("沈川", "沈青"));
    expect(c.history).toEqual(i === 3 ? [] : [old]);
    if (i !== 3) expect(c.versionMeta?.[0]?.remark).toBe("全书替换前");
    expect(c.formatted).toBe(null);
  }
  expect(updated.cards[0].title).toBe("沈川");
  const b = await open("../../App.tsx", { ...base, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  expect(b.value("id:draft")).toBe(original.replaceAll("沈川", "沈青"));
  await b.press("id:historyOpen");
  await b.waitFor("全书替换前");
  await b.press("id:historyRestore");
  await b.press("id:historyConfirm");
  await b.wait(500);
  expect(b.value("id:draft")).toBe(original);
  expect(saved(b).chapters[1].body).toBe(updated.chapters[1].body);
  expect(b.requests().length).toBe(0);
});
test("选区填入查找框、回车定位与目标重复替换，零命中不发起全书写入", async () => {
  const a = await launch();
  await find(a);
  await a.keyboard.press("enter");
  await a.waitFor("2/4");
  await a.keyboard.press("mod+f");
  expect(a.value("id:find")).toBe("沈川");
  await a.type("id:replacement", "沈川");
  expect(a.enabled("本章替换")).toBe(false);
  await a.clear("id:find");
  await a.type("id:find", "不在正文中");
  await a.press("搜索全书");
  await a.waitFor("全书正文 · 0 章 · 0 处");
  await a.press("全书替换");
  await a.waitFor("全书没有可替换的匹配项");
  expect(a.shows("id:findConfirm")).toBe(false);
  expect(a.value("id:draft")).toBe(original);
});
test("全书结果打开时单章替换，标记过期且下一处改用新的命中集", async () => {
  const a = await launch();
  await find(a);
  await a.type("id:replacement", "沈青");
  await a.press("搜索全书");
  await a.waitFor("1/7");
  await a.press("本章替换");
  await a.waitFor("正文已变化，下次定位时将重新搜索。");
  await a.press("下一个匹配");
  await a.waitFor("全书正文 · 3 章 · 3 处");
  await a.waitFor("1/3");
  expect(a.value("id:draft")).toBe(book.chapters[1].body);
  await a.press("返回本章");
  await a.press("id:findClose");
  await a.press("id:findOpen");
  expect(a.value("id:find")).toBe("沈川");
  expect(a.value("id:replacement")).toBe("沈青");
  await a.press("id:findClose");
  await a.wait(460);
  expect(saved(a).chapters[0].versionMeta?.[0]?.remark).toBe("本章替换前");
});
test("当前章节可查找但其它命中章节受保护，整书不产生半次替换或多余版本", async () => {
  const data = editingBook();
  data.books[0].chapters[4].workflowIncomplete = true;
  const a = await launch(data);
  await find(a);
  await a.type("id:replacement", "沈青");
  await a.press("全书替换");
  await a.waitFor(
    "匹配章节中包含生成中、待确认或暂不可替换的正文，请先处理后再替换",
  );
  expect(a.shows("id:findConfirm")).toBe(false);
  expect(a.value("id:draft")).toBe(original);
  expect(saved(a).chapters.every((c) => !c.history.length)).toBe(true);
});
test("查找框连续回车只循环命中，不在原稿插入回车，跨章后仍可继续查找", async () => {
  const a = await launch();
  await find(a);
  for (const expected of ["2/4", "3/4", "4/4", "1/4"]) {
    await a.keyboard.press("enter");
    await a.wait(85);
    expect(a.value("id:draft")).toBe(original);
    expect(a.shows(expected)).toBe(true);
    expect(a.shows("清除选择")).toBe(false);
  }
  await a.press("搜索全书");
  await a.waitFor("1/7");
  await a.type("id:find", "");
  for (const expected of ["2/7", "3/7", "4/7", "5/7", "6/7"]) {
    await a.keyboard.press("enter");
    await a.wait(120);
    expect(a.shows(expected)).toBe(true);
  }
  expect(a.value("id:draft")).toBe(book.chapters[2].body);
  expect(a.requests().length).toBe(0);
});
test("查找窗重开保留全书命中和替换词，关闭期间改稿需刷新，离开书籍后清除", async () => {
  const a = await launch();
  await find(a);
  await a.type("id:replacement", "沈青");
  await a.press("搜索全书");
  await a.waitFor("1/7");
  await a.press("id:findClose");
  await a.type("id:draft", "沈川");
  await a.press("id:findOpen");
  expect(a.value("id:replacement")).toBe("沈青");
  await a.waitFor("全书正文 · 4 章 · 7 处");
  await a.waitFor("正文已变化，下次定位时将重新搜索。");
  await a.press("下一个匹配");
  await a.waitFor("2/8");
  await a.press("id:findClose");
  await a.press("书架");
  await a.press("继续写作");
  await a.press("id:findOpen");
  expect(a.value("id:find")).toBe("");
  expect(a.shows("返回本章")).toBe(false);
});
test("连续局部替换支持空文本删除，撤销后新替换会中断重做，全书提交隔离旧步骤", async () => {
  const a = await launch();
  await find(a);
  await a.type("id:replacement", "林澈");
  await a.press("替换当前匹配");
  const first = original.replace("沈川", "林澈");
  expect(a.value("id:draft")).toBe(first);
  await a.clear("id:replacement");
  await a.press("替换当前匹配");
  expect(a.value("id:draft")).toBe(first.replace("沈川", ""));
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(first);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(original);
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe(first);
  await a.type("id:replacement", "安");
  await a.press("替换当前匹配");
  const before = first.replace("沈川", "安");
  expect(a.value("id:draft")).toBe(before);
  expect(a.enabled("id:draft-redo")).toBe(false);
  await a.press("全书替换");
  await a.waitFor("确认全书替换");
  await a.press("确认替换");
  await a.waitFor("已替换 4 章，共 5 处。原文可在章节历史中恢复。");
  expect(saved(a).chapters[0].history[0]).toBe(before);
  expect(a.enabled("id:draft-undo")).toBe(false);
  expect(a.enabled("id:draft-redo")).toBe(false);
});
test("撤销恢复跳转前选区和小浮条，正文不下移，重做与手动重选终止恢复状态", async () => {
  const a = await launch();
  await find(a);
  await a.press("下一个匹配");
  const top = a.layout("id:draft")?.y;
  await a.type("id:replacement", "南风");
  await a.press("替换当前匹配");
  const updated = a.value("id:draft");
  await a.press("id:draft-undo");
  await a.waitFor("id:selectionMenu");
  expect(a.layout("id:draft")?.y).toBe(top);
  expect(a.shows("清除选择")).toBe(false);
  expect(a.value("id:draft")).toBe(original);
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe(updated);
  expect(a.shows("id:selectionMenu")).toBe(false);
  await a.press("id:draft-undo");
  await a.waitFor("id:selectionMenu");
  await a.type("id:draft", "");
  await a.keyboard.press("right");
  await a.keyboard.press("shift+left");
  await a.waitFor("清除选择");
  expect(a.shows("id:selectionMenu")).toBe(false);
  expect(a.value("id:draft")).toBe(original);
});
test("目录只按显示标题筛选，命中数随卷章变化，正文另走全书查找", async () => {
  const a = await launch();
  await a.press("第一卷");
  await a.type("id:bookSearch", " 灯塔 ");
  await a.waitFor("id:volume-0 >> 1章");
  expect(a.shows("id:chapter-0")).toBe(false);
  expect(a.shows("id:chapter-1")).toBe(true);
  await a.press("清除搜索");
  expect(a.shows("id:chapter-1")).toBe(false);
  await a.type("id:bookSearch", "第一卷");
  await a.waitFor("id:volume-0 >> 5章");
  await a.press("清除搜索");
  await a.type("id:bookSearch", "沈川");
  await a.waitFor("未找到匹配的章节或卷");
  await find(a);
  await a.press("搜索全书");
  await a.waitFor("全书正文 · 4 章 · 7 处");
  expect(a.value("id:bookSearch")).toBe("沈川");
  expect(a.value("id:draft")).toBe(original);
});
test("旧稿章节交错时跟随目录卷序循环，点击摘要选中对应的原章", async () => {
  const lib = editingBook(),
    owner = lib.books[0];
  owner.volumeNames = ["雾港", "空卷", "归途"];
  owner.chapters.forEach((r, i) => {
    r.volume = i % 2 ? "归途" : "雾港";
  });
  const a = await launch(lib);
  await find(a);
  await a.press("搜索全书");
  await a.waitFor("全书正文 · 4 章 · 7 处");
  await a.waitFor("id:findChapter-1 >> 第3章 迷雾");
  await a.press("上一个匹配");
  await a.waitFor("7/7");
  expect(a.value("id:draft")).toBe(owner.chapters[1].body);
  await a.press("下一个匹配");
  await a.waitFor("1/7");
  expect(a.value("id:draft")).toBe(original);
  await a.press("id:findChapter-1");
  await a.waitFor("5/7");
  expect(a.value("id:draft")).toBe(owner.chapters[2].body);
});
test("单处替换和重做后继续输入落在新词末尾，整章替换计算前文长度差", async () => {
  for (const scope of ["single", "redo", "all", "delete"]) {
    const lib = editingBook(),
      body = "序沈川甲\n乙沈川丙沈川丁";
    lib.books[0].chapters[0].body = body;
    const a = await launch(lib);
    await a.keyboard.press("mod+f");
    await a.type("id:find", "沈川");
    await a.press("下一个匹配");
    await a.waitFor("2/3");
    const word = scope === "delete" ? "" : "陆长风";
    if (word) await a.type("id:replacement", word);
    await a.press(scope === "all" ? "本章替换" : "替换当前匹配");
    const prefix = (scope === "all" ? "序陆长风" : "序沈川") + "甲\n乙" + word;
    const suffix = scope === "all" ? "丙陆长风丁" : "丙沈川丁";
    expect(a.value("id:draft")).toBe(prefix + suffix);
    if (scope === "redo") {
      await a.press("id:draft-undo");
      await a.waitFor("id:selectionMenu");
      await a.press("id:draft-redo");
    }
    await a.press("id:findClose");
    await a.wait(120);
    await a.type("id:draft", "");
    await a.keyboard.press("x");
    console.log(scope, a.value("id:draft"));
    expect(a.value("id:draft")).toBe(prefix + "x" + suffix);
  }
}, 30000);
test("单段纯文本替换后光标随新词长度移动，重做后输入不覆盖相邻字符", async () => {
  const lib = editingBook();
  lib.preferences.typewriter = 50;
  lib.books[0].chapters[0].body = "晨雾升起，雾散尽。";
  const a = await launch(lib);
  await a.press("字体");
  await a.press("纯文本输入");
  await a.press("完成");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.keyboard.press("mod+f");
  await a.type("id:find", "雾");
  await a.press("下一个匹配");
  await a.waitFor("2/2");
  await a.type("id:replacement", "晨光");
  await a.press("本章替换");
  expect(a.value("id:draft")).toBe("晨晨光升起，晨光散尽。");
  await a.press("id:draft-undo");
  await a.wait(100);
  await a.press("id:draft-redo");
  await a.press("id:findClose");
  await a.wait(120);
  await a.type("id:draft", "");
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe("晨晨光升起，晨光x散尽。");
});
test("关闭查找时从临时高亮切回普通输入框仍保留替换点", async () => {
  const lib = editingBook();
  lib.books[0].cards = [];
  lib.books[0].chapters[0].body = "早潮来了，晚潮退去。";
  const a = await launch(lib);
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.keyboard.press("mod+f");
  await a.type("id:find", "潮");
  await a.waitFor("id:formattedDraft");
  await a.press("下一个匹配");
  await a.waitFor("2/2");
  await a.type("id:replacement", "风浪");
  await a.press("替换当前匹配");
  await a.press("id:findClose");
  await a.wait(120);
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.type("id:draft", "");
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe("早潮来了，晚风浪x退去。");
});
