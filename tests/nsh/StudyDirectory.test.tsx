import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";

test("拆书长目录从已选章连续滚动到首尾，右键选章，筛选后恢复定位", async () => {
  const d = initial(),
    b = d.books[0];
  delete d.starterId;
  b.name = "长河夜航";
  b.studySource = true;
  b.chapters = Array.from({ length: 1000 }, (_, i) => {
    const c = chapter(i + 1);
    c.title =
      "第" +
      (i + 1) +
      "章 " +
      ["江畔", "远灯", "渡口", "行舟", "风雪", "夜雨", "归帆"][i % 7];
    c.body = "江上月明，舟行千里。";
    if (i % 20 === 0)
      c.studyWork = {
        state: "invalid",
        key: studyHash(JSON.stringify({ 章题: c.title, 正文: c.body })),
      };
    return c;
  });
  b.index = 960;
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 917,
    platform: "macos",
    network: {},
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  const list = "id:studyChapterList";
  await a.wait(450);
  expect(a.accessibility("id:studyChapter-961")?.selected).toBe(true);
  expect(a.shows("id:studyRetry-961")).toBe(true);
  expect(a.shows("id:studyChapter-1")).toBe(false);
  const row = a.layout("id:studyChapter-961")!,
    box = a.layout(list)!;
  expect(row.y >= box.y && row.y + row.height <= box.y + box.height).toBe(true);
  await a.scroll(list, 90000);
  await a.wait(400);
  expect(a.shows("id:studyChapter-1000")).toBe(true);
  expect(a.shows("id:studyChapter-961")).toBe(false);
  await a.rightClick("id:studyChapter-999");
  await a.waitFor("id:studyMenuAnalyze");
  await a.press("id:studyMenuAnalyze");
  expect(a.accessibility("id:studyChapter-999")?.selected).toBe(true);
  await a.press("取消结构化生成");
  await a.press("id:studyFilter-失败");
  await a.wait(400);
  expect(a.shows("id:studyChapter-999")).toBe(false);
  expect(a.shows("id:studyRetry-1")).toBe(true);
  await a.press("id:studyFilter-全部");
  await a.wait(400);
  expect(a.accessibility("id:studyChapter-999")?.selected).toBe(true);
  await a.press("id:studyFilter-失败");
  await a.wait(400);
  await a.press("id:studyChapter-1");
  await a.press("id:studyFilter-全部");
  await a.wait(400);
  await a.scroll(list, 1150);
  await a.wait(300);
  await a.scroll(list, -1150);
  await a.wait(400);
  expect(a.shows("id:studyChapter-1")).toBe(true);
  expect(a.shows("id:studyChapter-999")).toBe(false);
  expect(a.requests().length).toBe(0);
});
