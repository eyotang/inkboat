import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const options = { width: 1320, height: 812, platform: "macos" as const };
test("首页分栏，切换作品和统计后直接回到正文，参考与排版不绕行工具", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.waitFor("我的书架");
  expect(app.layout("我的作品")!.x < app.layout("我的书架")!.x).toBe(true);
  expect(app.layout("id:homeNote")!.x > app.layout("我的书架")!.x).toBe(true);
  await app.press("我的作品");
  await app.press("码字统计");
  await app.waitFor("今日概览 · 共 0 字");
  await app.press("返回首页");
  await app.press("继续写作");
  await app.type("id:draft", "风过长堤");
  await app.press("排版");
  await app.press("完成排版");
  await app.press("素材");
  const page = app.layout("id:draft")!,
    cards = app.layout("id:cardScroll")!;
  console.log("page", page, "cards", cards);
  expect(page.x + page.width <= cards.x && page.height > 400).toBe(true);
  await app.setViewport(500, 475);
  await app.press("收起参考");
  expect(app.value("id:draft")).toBe("风过长堤");
  await app.press("全屏");
  await app.press("退出全屏");
  await app.press("工具");
  await app.press("专注写作");
  await app.press("退出专注");
  expect(app.requests().length).toBe(0);
});
test("历史能读到结尾，取消不改稿，正文变化使旧确认失效，再确认才替换", async () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  const start = "风吹过长堤。".repeat(30) + "\n";
  c.body = start + "灯灭";
  c.history = [start + "灯亮"];
  c.saved = Date.now();
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("历史");
  await app.press("与当前对比");
  await app.waitFor("灯亮");
  await app.waitFor("灯灭");
  await app.press("恢复上版");
  expect(app.value("id:draft")).toBe(c.body);
  await app.press("取消恢复");
  await app.press("恢复上版");
  await app.type("id:draft", "了");
  expect(app.shows("确认恢复")).toBe(false);
  expect(app.value("id:draft")).toBe(c.body + "了");
  await app.press("恢复上版");
  await app.press("确认恢复");
  expect(app.value("id:draft")).toBe(c.history[0]);
  await app.wait(380);
  expect(
    JSON.parse(
      app.storage()["library.v1"],
    ).books[0].chapters[0].history.includes(c.body + "了"),
  ).toBe(true);
});
test("窄窗工具按用途定位，找回笔稿只需一次返回", async () => {
  const app = await open("../../App.tsx", { ...options, width: 500, height: 475 });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "潮声");
  await app.press("工具");
  await app.press("导入导出");
  await app.wait(80);
  expect(app.layout("选择砚舟 ZIP")?.clipped).toBe(false);
  await app.press("卷章");
  await app.wait(80);
  expect(app.layout("新建空卷")?.clipped).toBe(false);
  await app.press("返回正文");
  expect(app.value("id:draft")).toBe("潮声");
});
test("本章排版直接加引用，再以普通模式续写，重开保留引用和旧版", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "灯火\n归航");
  await app.press("排版");
  await app.press("引用");
  await app.press("完成排版");
  expect(app.value("id:draft")).toBe("灯火\n归航");
  await app.type("id:draft", "。");
  await app.wait(380);
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.press("导出 JSON");
  const c = JSON.parse(next.value("id:transfer")!).books[0].chapters[0];
  expect(c.body).toBe("灯火\n归航。");
  expect(c.formatted.doc.content[0].type).toBe("blockquote");
  expect(c.formatted.doc.content[1].content[0].text).toBe("归航。");
  expect(c.history.includes("灯火\n归航")).toBe(true);
});
test("正文选区进入排版后只加粗第二段的同名词，保留第一段与后文", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "晚风\n岸边的晚风停了");
  await app.press("替换");
  await app.type("id:find", "晚风");
  await app.press("下一个匹配");
  await app.press("排版");
  await app.press("粗体");
  await app.press("完成排版");
  await app.wait(380);
  const c = JSON.parse(app.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe("晚风\n岸边的晚风停了");
  const blocks = c.formatted?.doc.content;
  console.log("选区排版", JSON.stringify(blocks));
  expect(blocks?.[0].content[0].marks?.length || 0).toBe(0);
  expect(blocks?.[1].content[1]?.text).toBe("晚风");
  expect(blocks?.[1].content[1]?.marks[0].type).toBe("bold");
  expect(blocks?.[1].content[2]?.text).toBe("停了");
});
test("长书架小窗首屏留出常用工具，历史确认和排版收尾始终可见", async () => {
  const l = initial();
  for (let n = 2; n <= 12; n++)
    l.books.push({ ...initial().books[0], name: "合成书" + n, localBookId: n });
  l.books[0].chapters[0].history = ["旧版"];
  l.books[0].chapters[0].body = "当前稿";
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await app.waitFor("已保存");
  for (const width of [500, 756, 900, 1100, 1216]) {
    await app.setViewport(width, 475);
    expect(app.layout("id:quick-灵感速记")?.clipped).toBe(false);
    await app.press("继续写作");
    for (const label of ["历史", "工具", "排版", "全屏", "素材"]) {
      expect(app.layout(label)?.clipped).toBe(false);
    }
    await app.press("历史");
    await app.press("恢复上版");
    expect(app.layout("确认恢复")?.clipped).toBe(false);
    await app.press("取消恢复");
    await app.press("收起历史");
    await app.press("排版");
    expect(app.layout("完成排版")?.clipped).toBe(false);
    await app.press("完成排版");
    expect(app.value("id:draft")).toBe("当前稿");
    await app.press("书架");
    console.log(width, "首屏与确认通过");
  }
});
test("默认窗排版命令分组，撤销重做与完成同排，正文可退出引用", async () => {
  const app = await open("../../App.tsx", { ...options, width: 1216, height: 780 });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "灯塔\n晚风");
  await app.press("排版");
  const row = (label: string) => app.layout(label)!.y;
  console.log("两组排版控件纵坐标", ["撤销", "重做", "完成排版", "粗体", "编号"].map(row));
  expect(row("撤销")).toBe(row("重做"));
  expect(Math.abs(row("重做") - row("完成排版")) < 3).toBe(true);
  expect(row("粗体")).toBe(row("编号"));
  expect(row("重做") < row("粗体")).toBe(true);
  await app.press("引用");
  await app.press("正文");
  await app.press("完成排版");
  await app.wait(360);
  const c = JSON.parse(app.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe("灯塔\n晚风");
  expect(c.formatted.doc.content[0].type).toBe("paragraph");
});
