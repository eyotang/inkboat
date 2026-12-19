import { open, test, expect } from "nsh/test";
test("⌘K 跨作品和功能，目录全书查找、⌘F 独立", async () => {
  const books = ["海潮", "孤岛"].map((name, i) => ({
    name,
    notes: "",
    index: 0,
    chapters: [
      { title: "渡口", body: i ? "孤帆" : "旧文", history: [] },
      { title: "第二章", body: "灯塔", history: [] },
    ],
  }));
  const opts = { width: 1150, height: 820, platform: "macos" as const };
  const a = await open("./App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify({ books, index: 0 }) },
  });
  await a.waitFor("已保存");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "孤岛");
  await a.waitFor("› 作品 · 孤岛 #2");
  await a.keyboard.press("enter");
  await a.waitFor("孤帆");
  await a.type("id:bookSearch", "灯塔");
  expect(a.shows("id:chapter-0")).toBe(false);
  expect(a.shows("id:chapter-1")).toBe(true);
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "灯塔");
  await a.waitFor("没有匹配的作品或功能");
  await a.keyboard.press("escape");
  expect(a.value("id:bookSearch")).toBe("灯塔");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "mxgl");
  await a.keyboard.press("enter");
  await a.waitFor("读取本机模型");
  expect(a.requests().length).toBe(0);
  await a.keyboard.press("mod+f");
  await a.waitFor("本章替换");
  await a.waitFor("已保存");
  const next = await open("./App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("孤帆");
});
test("窄窗键盘上下切换作品与功能", async () => {
  const a = await open("./App.tsx", {
    platform: "macos",
    width: 480,
    height: 700,
  });
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.keyboard.press("down");
  await a.waitFor("› 功能 · 我的作品");
  await a.keyboard.press("up");
  await a.waitFor("› 功能 · 首页");
  await a.keyboard.press("escape");
  expect(a.shows("全局搜索")).toBe(false);
});
test("书架搜索码字统计直达趋势，关闭返回书架", async () => {
  const a = await open("./App.tsx", {
    platform: "macos",
    width: 640,
    height: 720,
  });
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "码字统计");
  await a.keyboard.press("enter");
  await a.waitFor("范围 · 全部");
  await a.press("关闭搜索");
  await a.waitFor("继续写作");
  expect(a.requests().length).toBe(0);
});
test("同名功能优先，窄窗环绕末项自动可见", async () => {
  const books = Array.from({ length: 21 }, (_, i) => ({
    name: i === 20 ? "码字统计" : "测试海" + (i + 1),
    index: 0,
    notes: "",
    chapters: [{ title: "渡口", body: "正文" + (i + 1), history: [] }],
  }));
  const a = await open("./App.tsx", {
    width: 480,
    height: 620,
    platform: "macos",
    storage: { "library.v1": JSON.stringify({ books, index: 0 }) },
  });
  await a.waitFor("已保存");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "码字统计");
  await a.waitFor("› 功能 · 码字统计");
  await a.keyboard.press("escape");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "测试海");
  await a.keyboard.press("up");
  await a.waitFor("› 作品 · 测试海20 #20");
  await a.wait(100);
  const frame = a.layout("› 作品 · 测试海20 #20");
  console.log("last", frame);
  expect(frame?.clipped).toBe(false);
  await a.keyboard.press("down");
  await a.wait(60);
  expect(a.layout("› 作品 · 测试海1 #1")?.clipped).toBe(false);
  for (let i = 2; i <= 20; i++) {
    await a.keyboard.press("down");
    await a.wait(20);
    expect(a.layout("› 作品 · 测试海" + i + " #" + i)?.clipped).toBe(false);
  }

  await a.keyboard.press("enter");
  await a.waitFor("正文20");
});
test("反馈草稿仅复制不发送", async () => {
  const a = await open("./App.tsx", {
    width: 480,
    height: 620,
    platform: "macos",
  });
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "反馈");
  await a.keyboard.press("enter");
  await a.type("id:feedback", "合成复现");
  await a.press("展开反馈草稿");
  expect(a.value("id:rescue")).toBe("合成复现");
  expect(a.requests().length).toBe(0);
});
