import { open, test, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";

const options = { width: 1216, height: 780, platform: "macos" as const };
function storage() {
  const l = initial();
  l.books[0].notes = "第一本私有设定";
  l.groupNames = ["海岛"];
  return { "library.v1": JSON.stringify(l) };
}
test("首页开新书，取消无副作用，落笔保存简介、分组和标签，重开仍可搜索编辑", async () => {
  const a = await open("../../App.tsx", { ...options, storage: storage() });
  await a.waitFor("已保存");
  await a.press("创建新作品");
  await a.waitFor("落笔");
  await a.press("落笔");
  await a.waitFor("请输入作品名称");
  await a.type("id:bookName", "临时稿");
  await a.press("取消");
  await a.waitFor("找到 1 部作品");
  await a.press("创建作品");
  expect(a.value("id:bookName")).toBe("");
  await a.type("id:bookName", "潮声");
  await a.press("番茄");
  await a.press("第一人称");
  await a.press("女频");
  await a.press("请选择作品分类");
  await a.press("科幻未来");
  await a.press("未分组");
  await a.press("海岛");
  await a.type("id:bookTag", "邮轮");
  await a.keyboard.press("enter");
  await a.type("id:bookIntro", "深潜");
  await a.press("落笔");
  await a.type("id:draft", "潜入深海");
  await a.wait(400);
  const lib = JSON.parse(a.storage()["library.v1"]);
  expect(lib.books.length).toBe(2);
  expect(lib.books[0].notes).toBe("第一本私有设定");
  expect(lib.index).toBe(1);
  const item = lib.books[1];
  expect(item.groupOverride).toBe("海岛");
  expect(item.profile.platform).toBe("番茄小说");
  expect(item.profile.perspective).toBe("第一人称");
  expect(item.profile.audience).toBe("female");
  expect(item.profile.tags.join(" ")).toBe("系统 腹黑 邮轮");
  expect(item.profile.intro).toBe("深潜");
  expect(item.profile.category).toBe("科幻未来");
  expect(item.chapters[0].body).toBe("潜入深海");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", {
    ...options,
    width: 500,
    height: 475,
    storage: a.storage(),
  });
  await b.waitFor("已保存");
  await b.press("我的作品");
  await b.type("id:findBooks", "邮轮");
  await b.press("海岛 · 1");
  await b.press("编辑作品");
  expect(b.value("id:bookIntro")).toBe("深潜");
  await b.type("id:bookIntro", "之旅");
  await b.press("落笔");
  await b.waitFor("修改成功");
  expect(b.shows("id:bookName")).toBe(false);
  await b.waitFor("深潜之旅");
  await b.wait(400);
  expect(JSON.parse(b.storage()["library.v1"]).books[1].profile.intro).toBe(
    "深潜之旅",
  );
  expect(b.requests().length).toBe(0);
});
test("批量筛选依次改组、删除和恢复，不更改同名的另一本书", async () => {
  const lib = initial();
  lib.books.push({
    ...book(2),
    name: lib.books[0].name,
    localBookId: 2,
    notes: "另一本",
  });
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.press("新建分组");
  await a.type("id:groupTitle", "北海");
  await a.press("创建");
  await a.type("id:findBooks", "另一本");
  await a.press("更多 ···");
  await a.press("移动分组");
  await a.press("北海");
  await a.press("确认移动");
  await a.press("北海 · 1");
  await a.press("管理分组");
  await a.press("重命名");
  await a.type("id:groupTitle", "组");
  await a.press("保存");
  await a.waitFor("北海组 · 1");
  await a.press("更多 ···");
  await a.press("删除作品");
  await a.press("确认删除作品");
  await a.waitFor("没有匹配作品");
  await a.press("回收站");
  await a.press("恢复作品");
  await a.press("关闭");
  await a.waitFor("找到 1 部作品");
  await a.press("管理分组");
  await a.press("删除");
  await a.press("确认删除分组");
  await a.waitFor("未分组 · 1");
  await a.wait(400);
  const next = JSON.parse(a.storage()["library.v1"]);
  expect(next.books.length).toBe(2);
  expect(next.books[0].groupOverride).toBe(null);
  expect(next.books[1].groupOverride).toBe("");
  expect(next.books[1].notes).toBe("另一本");
  expect(a.requests().length).toBe(0);
});

test("简介生成核对输入和温度，仅润色可撤销，取消建书不会污染已有工作流", async () => {
  const app = await open("../../App.tsx", {
    ...options,
    storage: { ...storage(), "model.local.remembered": "fixture" },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "山巅浮出海面" },
      },
    },
  });
  await app.waitFor("已保存");
  await app.press("创建新作品");
  await app.type("id:bookName", "星川");
  await app.press("生成");
  await app.waitFor("请先选择作品分类，AI 会按分类和平台风格生成简介");
  await app.press("请选择作品分类");
  await app.press("都市高武");
  await app.type("id:bookIntro", "原本的简介");
  await app.press("生成");
  await app.waitFor("本机模型 · fixture · 温度 0.95");
  expect(app.requests().length).toBe(0);
  await app.press("确认发送到本机模型");
  await app.waitFor("AI 已生成作品简介");
  expect(app.texts().includes("撤销")).toBe(false);
  expect(app.value("id:bookIntro")).toBe("山巅浮出海面");
  const body = JSON.parse(app.requests()[0].body!);
  expect(body.prompt.includes("星川") && body.prompt.includes("都市高武")).toBe(
    true,
  );
  expect(/第一本私有设定|原本的简介/.test(body.prompt)).toBe(false);
  expect(body.options.temperature).toBe(0.95);
  expect(body.system.length > 0).toBe(true);
  expect(body.prompt.startsWith("【作品信息】\n书名：星川\n")).toBe(true);
  await app.type("id:bookIntro", "之前");
  await app.press("AI 润色");
  await app.press("确认发送到本机模型");
  await app.waitFor("AI 已完成润色");
  expect(
    JSON.parse(app.requests()[1].body!).prompt.includes(
      "【待润色简介】\n山巅浮出海面之前",
    ),
  ).toBe(true);
  await app.press("撤销");
  expect(app.value("id:bookIntro")).toBe("山巅浮出海面之前");
  await app.press("取消");
  await app.wait(350);
  const data = JSON.parse(app.storage()["library.v1"]);
  expect(data.books.length).toBe(1);
  expect(data.books[0].runs.length).toBe(0);
});
