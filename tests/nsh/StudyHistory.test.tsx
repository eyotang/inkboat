import { open, test, expect } from "nsh/test";
import { initial, book, chapter } from "../../src/core/library";
import { newStudyProject } from "../../src/core/studyCheckpoint";
import { profileDefaults } from "../../src/core/bookProfile";
import { studyHash } from "../../src/exchange/breakdown";
const options = {
  platform: "macos" as const,
  width: 1280,
  height: 780,
  network: {},
};
function project(n: number) {
  const b = book(n);
  b.localBookId = n;
  b.name = "渡口" + n;
  b.studySource = true;
  b.studyProject = {
    ...newStudyProject(),
    id: -n,
    created: new Date(Date.UTC(2025, 1, n)).toISOString(),
    updated: "",
    author: "作者" + n,
  };
  b.chapters = [
    { ...chapter(1), title: "孤舟", body: "停航", studyChapterId: -1000 - n },
    { ...chapter(2), title: "远灯", body: "灯下有信" },
  ];
  b.studyNotes = { 编辑手记: "线索" };
  b.index = 1;
  return b;
}
test("拆书历史连续滚动，按创建时间回退排序，搜索命中展示标签和作者，重用行对应正确项目", async () => {
  const d = initial();
  delete d.starterId;
  d.books = Array.from({ length: 24 }, (_, i) => project(i + 1));
  d.lastBookId = 24;
  const b = d.books[1];
  b.profile = { ...profileDefaults(), tags: ["旧港"] };
  b.studyProject!.updated = new Date(Date.UTC(2026, 2, 1)).toISOString();
  b.chapters[0].studyIndexKey = studyHash(
    JSON.stringify({ 章题: "孤舟", 正文: "停航" }),
  );
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(d) },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("拆书历史");
  await a.waitFor("共 24 条记录");
  await a.waitFor("已生成 1/2 章的章节卡");
  const top = a.layout("继续拆书 · 渡口2")!,
    next = a.layout("继续拆书 · 渡口24")!;
  expect(top.y < next.y).toBe(true);
  expect(a.shows("显示更多项目")).toBe(false);
  await a.scroll("id:studyHistoryList", 4000);
  await a.waitFor("继续拆书 · 渡口1");
  await a.press("id:studyDelete-1");
  await a.waitFor("《渡口1》");
  await a.press("取消删除");
  await a.waitFor("继续拆书 · 渡口1");
  expect(a.layout("id:studyDelete-1")?.clipped).toBe(false);
  await a.type("id:studySearch", "旧港");
  await a.waitFor("共 1 条记录");
  await a.waitFor("继续拆书 · 渡口2");
  await a.clear("id:studySearch");
  await a.type("id:studySearch", "作者17");
  await a.waitFor("继续拆书 · 渡口17");
  await a.press("删除");
  await a.waitFor("《渡口17》");
  await a.press("取消删除");
  await a.press("继续拆书 · 渡口17");
  await a.waitFor("灯下有信");
  await a.press("id:studyChapter-1");
  await a.press("id:studySwitch");
  await a.waitFor("id:studySearch");
  expect(a.value("id:studySearch")).toBe("作者17");
  await a.press("继续拆书 · 渡口17");
  expect(a.accessibility("id:studyChapter-1")?.selected).toBe(true);
  await a.press("id:studySwitch");
  await a.clear("id:studySearch");
  await a.type("id:studySearch", "作者18");
  await a.press("继续拆书 · 渡口18");
  await a.waitFor("渡口18");
  expect(a.accessibility("id:studyChapter-2")?.selected).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("唯一拆书项目可撤销删除，重启后从回收站恢复正文、笔记与选章", async () => {
  const d = initial();
  delete d.starterId;
  d.books = [project(1)];
  const a = await open("../../App.tsx", {
    ...options,
    width: 500,
    height: 475,
    storage: { "library.v1": JSON.stringify(d) },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("拆书历史");
  await a.press("删除");
  await a.waitFor("确认移入回收站");
  expect(a.layout("确认移入回收站")?.clipped).toBe(false);
  await a.press("确认移入回收站");
  await a.waitFor("暂无拆书记录");
  await a.press("关闭拆书历史");
  expect(a.shows("进入拆解工作台")).toBe(false);
  await a.wait(450);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("我的作品");
  await b.waitFor("暂无作品");
  await b.press("回收站");
  await b.press("恢复作品");
  await b.waitFor("回收站空空如也");
  await b.wait(420);
  const stored = JSON.parse(b.storage()["library.v1"]);
  expect(stored.books.length).toBe(1);
  expect(stored.books[0].studyNotes.编辑手记).toBe("线索");
  expect(stored.books[0].studyProject.id).toBe(-1);
  const c = await open("../../App.tsx", { ...options, storage: b.storage() });
  await c.waitFor("已保存");
  await c.press("id:quick-竞品拆书");
  await c.press("拆书历史");
  await c.press("继续拆书 · 渡口1");
  await c.waitFor("灯下有信");
  expect(c.accessibility("id:studyChapter-2")?.selected).toBe(true);
  expect(c.requests().length).toBe(0);
});
