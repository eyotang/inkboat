import { open, test, expect } from "nsh/test";
const books = Array.from({ length: 22 }, (_, i) => ({
  localBookId: i + 1,
  name: "归途" + (i + 1),
  notes: "",
  index: 0,
  chapters: [
    {
      title: "前言",
      body: i === 0 ? "" : "正文 " + (i + 1) + "。",
      history: [],
      saved: 1700000000000 + i * 1000,
    },
  ],
}));
async function start(width = 1216, height = 810) {
  const raw = JSON.stringify({ books, index: 0 });
  const a = await open("./SearchProbe.tsx", {
    platform: "macos",
    width,
    height,
    storage: { "library.v1": raw },
  });
  await a.waitFor("已保存");
  return a;
}
test("桌面搜索分组、字数、更新时间顺序、空结果及背景关闭", async () => {
  const a = await start();
  await a.keyboard.press("mod+k");
  await a.waitFor("id:globalSearch");
  console.log("panel", a.layout("id:globalSearch"));
  expect(a.layout("id:globalSearch")?.width).toBe(560);
  await a.waitFor("id:searchActive-首页");
  await a.waitFor("功能");
  await a.waitFor("作品");
  await a.waitFor("5字");
  expect(a.shows("id:searchFeature-工作流历史")).toBe(false);
  expect(a.shows("id:searchBook-1")).toBe(false);
  expect(a.shows("id:searchBook-3")).toBe(true);
  await a.type("id:globalQuery", "无此名称");
  await a.waitFor("没有匹配的结果");
  await a.keyboard.press("enter");
  expect(a.shows("id:globalSearch")).toBe(true);
  await a.press("id:searchBackdrop");
  expect(a.shows("id:globalSearch")).toBe(false);
  await a.press("id:搜索作品或功能");
  expect(a.value("id:globalQuery")).toBe("");
  await a.keyboard.press("mod+k");
  expect(a.shows("id:globalSearch")).toBe(false);
});
test("窄窗跳到第20本、首尾环绕和鼠标激活，回车打开对应作品", async () => {
  const a = await start(480, 620);
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "归途");
  await a.waitFor("id:searchBook-22");
  expect(a.layout("id:globalSearch")?.width).toBe(432);
  await a.keyboard.press("up");
  await a.wait(120);
  console.log("last", a.layout("id:searchBook-3"));
  expect(a.layout("id:searchBook-3")?.clipped).toBe(false);
  await a.keyboard.press("down");
  await a.wait(120);
  expect(a.layout("id:searchBook-22")?.clipped).toBe(false);
  await a.hover("id:searchBook-21");
  await a.waitFor("id:searchActive-21");
  await a.keyboard.press("enter");
  await a.waitFor("正文 21。");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", " BDFX ");
  await a.keyboard.press("enter");
  await a.waitFor("id:rail-榜单风向");
  await a.waitFor("番茄小说网");
  expect(a.shows("id:globalSearch")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("选中当前页面或按 Esc 不卸载反馈草稿，切换功能走桌面主导航", async () => {
  const a = await start();
  await a.press("id:rail-问题反馈");
  await a.type("id:feedback", "留在本页");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "wtfk");
  await a.keyboard.press("enter");
  expect(a.value("id:feedback")).toBe("留在本页");
  await a.keyboard.press("mod+k");
  await a.keyboard.press("escape");
  expect(a.value("id:feedback")).toBe("留在本页");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "wdzp");
  await a.keyboard.press("enter");
  await a.waitFor("创建作品");
  expect(a.shows("id:feedback")).toBe(false);
});
test("长列表输入新关键词时首项可见，清空后可从功能首项导航", async () => {
  const a = await start(720, 475);
  await a.keyboard.press("mod+k");
  await a.keyboard.press("up");
  await a.wait(100);
  await a.type("id:globalQuery", "归");
  await a.wait(100);
  expect(a.layout("id:searchBook-22")?.clipped).toBe(false);
  await a.keyboard.press("up");
  await a.wait(100);
  await a.keyboard.press("backspace");
  await a.wait(100);
  expect(a.layout("id:searchFeature-首页")?.clipped).toBe(false);
});
test("默认十个功能入口与侧栏路由一致，不把已隐藏的附加入口混入首页", async () => {
  const a = await start();
  for (const [name, label] of Object.entries({
    我的作品: "创建作品",
    工作流建书: "创作方向与灵感",
    码字统计: "今日概览 · 共 0 字",
    榜单风向: "番茄小说网",
    竞品拆书: "筛选与选章",
    书籍检索: "导入本地书目",
    灵感素材: "只看本书",
    模型管理: "我的模型",
    问题反馈: "反馈中心",
    首页: "我的书架",
  })) {
    await a.keyboard.press("mod+k");
    await a.waitFor("id:globalQuery");
    await a.type("id:globalQuery", name);
    await a.waitFor("id:searchActive-" + name);
    await a.keyboard.press("enter");
    await a.waitFor(label);
    expect(a.shows("id:globalSearch")).toBe(false);
    console.log(name, label);
  }
  expect(a.requests().length).toBe(0);
});
