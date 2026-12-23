import { test, open, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  clock: {},
};
async function editor() {
  const data = initial();
  const b = data.books[0];
  b.chapters[0].body = "春光。江月。";
  b.chapters.push({ ...chapter(2), body: "梅花。" }, chapter(3));
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  a.clock!.pause();
  return a;
}
test("写作台就地听书切章停止旧声音，迟到的回调不会再播放下一句或跳章", async () => {
  const a = await editor();
  await a.press("朗读这一章");
  expect(a.shows("模拟 · 1 / 停止 · 0 / Tingting/180 春光。")).toBe(true);
  await a.press("id:chapter-1");
  expect(a.value("id:draft")).toBe("梅花。");
  await a.press("朗读这一章");
  await a.clock!.runFor(780);
  expect(a.shows("模拟 · 2 / 停止 · 1 / Tingting/180 梅花。")).toBe(true);
  expect(a.value("id:draft")).toBe("梅花。");
  await a.press("id:chapter-2");
  expect(a.enabled("id:inlineListen")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("就地朗读的语速、暂停与续听一次只播一句，退出后不会继续", async () => {
  const a = await editor();
  await a.press("id:inlineRate");
  await a.press("朗读设置");
  await a.press("粤语");
  await a.press("完成");
  await a.press("朗读这一章");
  await a.clock!.runFor(340);
  expect(a.shows("模拟 · 2 / 停止 · 0 / Sinji/220 江月。")).toBe(true);
  await a.press("暂停朗读");
  await a.clock!.runFor(410);
  expect(a.shows("模拟 · 2 / 停止 · 1 / Sinji/220 江月。")).toBe(true);
  await a.press("继续朗读");
  expect(a.shows("模拟 · 3 / 停止 · 1 / Sinji/220 江月。")).toBe(true);
  await a.press("书架");
  await a.clock!.runFor(1000);
  expect(a.shows("模拟 · 3 / 停止 · 2 / Sinji/220 江月。")).toBe(true);
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(3);
});
test("正文变化会暂停朗读，旧段落不会覆盖新稿和已重置的断点", async () => {
  const a = await editor();
  await a.press("朗读这一章");
  await a.clock!.runFor(340);
  await a.type("id:draft", "春来。");
  await a.clock!.runFor(1400);
  expect(a.shows("模拟 · 2 / 停止 · 1 / Tingting/180 江月。")).toBe(true);
  expect(a.value("id:draft")).toBe("春光。江月。春来。");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(0);
});
test("写作台字体宽度与首行缩进持久化，退出先显示本次码字和今日计划并保存", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  expect(a.value("id:chapterTitle")).toBe("第1章");
  const before = a.layout("id:draft")!;
  expect(Math.abs(before.width - 430) < 2).toBe(true);
  await a.press("字体");
  expect(a.accessibility("role:button[首行缩进]")?.selected).toBe(true);
  await a.press("首行缩进");
  await a.press("宽度增大");
  await a.press("完成");
  expect(a.layout("id:draft")!.width > before.width).toBe(true);
  await a.type("id:draft", "深秋山色");
  await a.press("退出");
  await a.waitFor("确定要离开书房？");
  expect(a.shows("距离目标还差 3,996 字，继续冲刺吧！")).toBe(true);
  expect(a.shows("id:sessionWords >> text:4")).toBe(true);
  await a.press("继续创作");
  expect(a.value("id:draft")).toBe("深秋山色");
  await a.press("退出");
  await a.press("退出书籍");
  await a.waitFor("id:worksScroll");
  await a.press("首页");
  await a.waitFor("继续写作");
  const data = JSON.parse(a.storage()["library.v1"]);
  expect(data.preferences.firstLineIndent).toBe(false);
  expect(data.preferences.contentWidth).toBe(65);
  expect(data.books[0].chapters[0].body).toBe("深秋山色");
  await a.press("继续写作");
  await a.press("退出");
  expect(a.shows("id:sessionWords >> text:0")).toBe(true);
});
