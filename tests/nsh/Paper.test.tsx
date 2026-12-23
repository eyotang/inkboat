import { open, test, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 900 };
test("总览、界面字号、网格与背景重开，错误图片不替换", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("管理书架");
  await app.waitFor("书架概览 · 0 部 · 今日 0 字 · 连续 0 天");
  await app.press("继续写作");
  await app.type("id:draft", "春来");
  await app.press("工具");
  await app.press("界面 110%");
  await app.press("开启网格线");
  await app.press("开启光标提示");
  const image = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    ),
    (x) => x.charCodeAt(0),
  );
  app.onPick(() => [{ name: "paper.png", data: image }]);
  await app.press("选择背景图片");
  await app.waitFor("背景图片已嵌入全库");
  app.onPick(() => [{ name: "bad.png", data: new Uint8Array([0]) }]);
  await app.press("选择背景图片");
  await app.waitFor("图片无效，请选 2 MB 以内的 PNG 或 JPEG");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("id:paperGrid");
  await next.waitFor("id:paperImage");
  expect(next.value("id:draft")).toBe("春来");
  await next.press("工具");
  await next.waitFor("界面字号 · 110%");
  await next.press("关闭光标提示");
  await next.press("移除背景");
  await next.press("系统字号");
  await next.press("工具");
  expect(next.shows("id:paperImage")).toBe(false);
});
test("按章标记位置，重启回到标记后插入", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "甲乙丙");
  await app.press("替换");
  await app.type("id:find", "乙");
  await app.press("下一个匹配");
  await app.press("工具");
  await app.press("记住本章位置");
  await app.waitFor("已记住本章位置");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("回到本章标记");
  await next.keyboard.press("x");
  expect(next.value("id:draft")).toBe("甲x乙丙");
});
test("500 宽放大后工具可达，网格与编辑区重合，光标脉冲自动消失", async () => {
  const app = await open("../../App.tsx", { ...opts, width: 500, clock: {} });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  await app.press("界面 110%");
  await app.press("开启网格线");
  await app.press("开启光标提示");
  const tool = app.layout("role:button[工具]")!;
  expect(tool.x + tool.width <= 500).toBe(true);
  await app.press("工具");
  const rect = app.layout("id:draft")!,
    sheet = app.layout("id:draftScroll")!,
    grid = app.layout("id:paperGrid")!;
  expect(
    grid.width === rect.width &&
      grid.y === sheet.y &&
      grid.height === sheet.height &&
      grid.y + grid.height === rect.y + rect.height &&
      rect.y > app.layout("id:chapterTitle")!.y &&
      grid.width > 200,
  ).toBe(true);
  app.clock!.pause();
  await app.type("id:draft", "点");
  await app.clock!.runFor(65);
  expect(app.shows("id:caretPulse")).toBe(true);
  expect(app.shows("id:typing-ripple")).toBe(true);
  await app.clock!.runFor(335);
  expect(app.shows("id:caretPulse")).toBe(false);
});
