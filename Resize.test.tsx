import { open, test, expect } from "nsh/test";
test("替换栏随窗口往返缩放，恢复中文原稿", async () => {
  const app = await open("./App.tsx", {
    width: 640,
    height: 720,
    platform: "macos",
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "江雾散尽，渡口来信。");
  await app.press("替换");
  await app.type("id:find", "江雾");
  for (const width of [500, 640, 900, 1280, 900, 640, 500, 640]) {
    await app.setViewport(width, 720);
    const rect = app.layout("id:replacement")!;
    expect(rect.width > 90 && rect.x + rect.width <= width).toBe(true);
    await app.clear("id:replacement");
    await app.type("id:replacement", "晨雾");
    await app.press("本章替换");
    expect(app.value("id:draft")).toBe("晨雾散尽，渡口来信。");
    await app.press("历史");
    const undo = app.layout("role:button[恢复上版]")!;
    expect(undo.x >= 0 && undo.x + undo.width <= width).toBe(true);
    console.log(width, rect.width, undo.x + undo.width);
    await app.press("恢复上版");
    expect(app.value("id:draft")).toBe("江雾散尽，渡口来信。");
    await app.press("替换");
  }
  await app.waitFor("已保存");
});
