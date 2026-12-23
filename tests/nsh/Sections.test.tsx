import { test, expect, open } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
const options = { width: 1320, height: 820, platform: "macos" as const };
const fixture = () => {
  const data = initial();
  const b = data.books[0];
  b.chapters[0].body = "雪花";
  b.chapters[0].history.push("雪");
  b.chapters.push({ ...chapter(2), body: "海风", volume: "第二卷" });
  return data;
};
async function start(data = fixture()) {
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  return app;
}
test("目录可给章卷改名，重复卷名不会覆盖原稿", async () => {
  const app = await start();
  await app.press("id:section-volume-0");
  await app.waitFor("管理分卷");
  await app.clear("id:section-name");
  await app.type("id:section-name", "第二卷");
  await app.press("重命名");
  await app.waitFor("已有同名分卷，请换一个卷名");
  await app.clear("id:section-name");
  await app.type("id:section-name", "冬");
  await app.press("重命名");
  await app.waitFor("冬");
  await app.press("id:section-chapter-0");
  await app.clear("id:section-name");
  await app.type("id:section-name", "出发");
  await app.press("重命名");
  await app.waitFor("已保存");
  const b = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(b.chapters[0].title).toBe("出发");
  expect(b.chapters[0].volume).toBe("冬");
  expect(b.chapters[0].history[0]).toBe("雪");
  expect(b.chapters[1].volume).toBe("第二卷");
});
test("移除章节需要二次确认，可以取消、撤销，整卷回收在重开后可恢复", async () => {
  const app = await start();
  await app.press("id:section-chapter-0");
  await app.press("删除");
  await app.press("取消");
  expect(app.value("id:draft")).toBe("雪花");
  await app.press("id:section-chapter-0");
  await app.press("删除");
  await app.press("移到回收站");
  expect(app.value("id:draft")).toBe("海风");
  await app.press("撤销删除");
  expect(app.value("id:draft")).toBe("雪花");
  await app.press("id:section-volume-0");
  await app.press("删除");
  await app.press("移到回收站");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("海风");
  await next.press("新建卷");
  await next.type("id:directoryVolume", "第一卷");
  await next.press("创建卷");
  await next.press("回收站");
  await next.waitFor("已有同名卷，将恢复到「第一卷（恢复）」");
  await next.press("id:restore-section-0");
  expect(next.value("id:draft")).toBe("雪花");
  await next.waitFor("已保存");
  const b = JSON.parse(next.storage()["library.v1"]).books[0];
  expect(b.chapters.length).toBe(2);
  expect(b.chapters[b.index].volume).toBe("第一卷（恢复）");
  expect(b.chapters[b.index].history[0]).toBe("雪");
  expect(b.volumeNames.includes("第一卷")).toBe(true);
  expect(b.sectionTrash.length).toBe(0);
});
test("删至空书后增删空卷不会生成占位章节，首次输入不覆盖回收稿", async () => {
  const app = await start(initial());
  await app.type("id:draft", "初稿");
  for (const id of ["section-chapter-0", "section-volume-0"]) {
    await app.press("id:" + id);
    await app.press("删除");
    await app.press("移到回收站");
  }
  await app.press("新建卷");
  await app.type("id:directoryVolume", "春");
  await app.press("创建卷");
  await app.press("id:section-volume-0");
  await app.clear("id:section-name");
  await app.type("id:section-name", "秋");
  await app.press("重命名");
  await app.waitFor("已保存");
  const read = () => JSON.parse(app.storage()["library.v1"]).books[0];
  expect(read().chapters.length).toBe(0);
  await app.type("id:draft", "新稿");
  await app.waitFor("已保存");
  expect(read().chapters[0].volume).toBe("秋");
  expect(read().chapters[0].body).toBe("新稿");
  expect(read().sectionTrash[1].rows[0].chapter.body).toBe("初稿");
});
