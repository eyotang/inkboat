import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
import { profileDefaults } from "../../src/core/bookProfile";
const options = { width: 1216, height: 780, platform: "macos" as const };

test("宽窗书卡悬停展开编辑和导出，离开后仍可从更多菜单进入", async () => {
  const lib = initial();
  lib.books[0].name = "潮汐";
  lib.books[0].profile = profileDefaults();
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.waitFor("潮汐");
  expect(a.viewStyle("导出作品")?.opacity).toBe(0);
  await a.hover("潮汐");
  expect(a.viewStyle("编辑作品")?.opacity).toBe(1);
  expect(a.viewStyle("导出作品")?.opacity).toBe(1);
  await a.hover("创建作品");
  expect(a.viewStyle("编辑作品")?.opacity).toBe(0);
  await a.press("更多 ···");
  await a.press("text:编辑作品");
  await a.waitFor("落笔");
  expect(a.value("id:bookName")).toBe("潮汐");
  expect(a.layout("id:bookName")?.x).toBeGreaterThan(a.layout("上传封面")!.x);
  await a.press("取消");
  expect(a.requests().length).toBe(0);
});

test("空书架开始创作，取消或退出不会保存占位稿，首次落笔只存一部作品", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.waitFor("暂无作品");
  await a.press("开始创作");
  await a.type("id:bookName", "放弃的作品");
  await a.keyboard.press("escape");
  await a.waitFor("暂无作品");
  expect(a.storage()["library.v1"]).toBe(undefined);
  await a.press("开始创作");
  expect(a.value("id:bookName")).toBe("");
  await a.type("id:bookName", "月满潮生");
  await a.press("请选择作品分类");
  await a.keyboard.press("escape");
  expect(a.value("id:bookName")).toBe("月满潮生");
  await a.press("请选择作品分类");
  await a.press("都市高武");
  await a.press("清空分类");
  await a.waitFor("请选择作品分类");
  await a.type("id:bookTag", "海风");
  await a.keyboard.press("enter");
  await a.waitFor("海风 ×");
  await a.keyboard.press("backspace");
  await a.press("落笔");
  await a.wait(450);
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.books.length).toBe(1);
  expect(saved.books[0].name).toBe("月满潮生");
  expect(saved.books[0].profile.tags).toEqual(["系统", "腹黑"]);
  expect(saved.books[0].profile.category).toBe("");
  expect(a.requests().length).toBe(0);
});

test("窄窗列表排序和卡片切换，表单底栏可达，已保存的空稿不被误认作初始占位", async () => {
  const lib = initial();
  lib.books.push({
    ...book(2),
    localBookId: 2,
    name: "海上月",
    profile: profileDefaults(),
  });
  lib.books[1].chapters[0].body = "归来";
  const a = await open("../../App.tsx", {
    ...options,
    width: 500,
    height: 475,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.waitFor("找到 2 部作品");
  expect(a.layout("列表查看")?.clipped).toBe(false);
  await a.press("列表查看");
  await a.press("最近更新");
  await a.press("字数最多");
  await a.waitFor("字数最多");
  expect(a.texts().indexOf("海上月") < a.texts().indexOf("作品 1")).toBe(true);
  await a.press("卡片查看");
  await a.press("创建作品");
  expect(a.layout("落笔")?.clipped).toBe(false);
  expect(a.layout("取消")?.clipped).toBe(false);
  await a.type("id:bookName", "山雨");
  await a.press("落笔");
  await a.wait(450);
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.books.length).toBe(3);
  expect(saved.books[0].name).toBe("作品 1");
  expect(a.requests().length).toBe(0);
});

test("建书弹窗为远程简介逐次核对让位，取消后恢复未保存的内容", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "model.local.scene.intro": "[远程:deepseek] fixture" },
  });
  await a.waitFor("尚未写入");
  await a.press("创建新作品");
  await a.type("id:bookName", "演示稿");
  await a.type("id:bookIntro", "未发出的简介");
  await a.press("AI 润色");
  await a.press("核对云端请求");
  await a.waitFor("核对云端请求 · DeepSeek");
  await a.press("取消请求");
  await a.waitFor("落笔");
  expect(a.value("id:bookName")).toBe("演示稿");
  expect(a.value("id:bookIntro")).toBe("未发出的简介");
  await a.press("取消");
  expect(a.requests().length).toBe(0);
  expect(a.storage()["library.v1"]).toBe(undefined);
});
