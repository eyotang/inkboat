import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";

const desktop = { width: 1216, height: 780, platform: "macos" as const };

test("空书架可取消建书，首次落笔没有额外的占位作品", async () => {
  const app = await open("../../App.tsx", desktop);
  await app.waitFor("暂无作品");
  await app.press("进入写作模式");
  await app.waitFor("落笔");
  await app.type("id:bookName", "不保存");
  await app.press("取消");
  await app.waitFor("暂无作品");
  expect(!app.storage()["library.v1"]).toBe(true);
  await app.press("开始创作");
  await app.type("id:bookName", "初次落笔");
  await app.press("落笔");
  await app.type("id:draft", "河面升起了雾。");
  await app.waitFor("已保存");
  const library = JSON.parse(app.storage()["library.v1"]);
  expect(library.books.length).toBe(1);
  expect(library.books[0].name).toBe("初次落笔");
  expect(library.books[0].chapters[0].body).toBe("河面升起了雾。");
  const next = await open("../../App.tsx", { ...desktop, storage: app.storage() });
  await next.waitFor("初次落笔");
  expect(next.shows("暂无作品")).toBe(false);
});

test("已保存的空白作品不得被初次建书逻辑复用", async () => {
  const old = initial();
  const app = await open("../../App.tsx", {
    ...desktop,
    storage: { "library.v1": JSON.stringify(old) },
  });
  await app.waitFor("已保存");
  expect(app.shows("暂无作品")).toBe(false);
  await app.press("创建新作品");
  await app.type("id:bookName", "空稿之后");
  await app.press("落笔");
  await app.waitFor("已保存");
  const library = JSON.parse(app.storage()["library.v1"]);
  expect(library.books.length).toBe(2);
  expect(library.books[0].name).toBe(old.books[0].name);
  expect(library.books[1].name).toBe("空稿之后");
});

test("内置文楷在写作区生效，只在设备记忆，重启后可切回系统字体", async () => {
  const app = await open("../../App.tsx", desktop);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("字体");
  await app.press("选择字体");
  await app.press("霞鹜文楷");
  await app.waitFor("已切换霞鹜文楷");
  const prefs = app.storage();
  expect(prefs["editor.local.font"]).toBe("@wenkai");
  expect(!prefs["library.v1"]).toBe(true);
  const next = await open("../../App.tsx", { ...desktop, storage: prefs });
  await next.waitFor("尚未写入");
  await next.press("继续写作");
  await next.press("字体");
  await next.waitFor("正文字体 · LXGW WenKai");
  await next.press("选择字体");
  await next.press("恢复系统字体");
  await next.waitFor("正文字体 · 系统");
  expect(!next.storage()["editor.local.font"]).toBe(true);
});
