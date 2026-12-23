import { expect, open, test } from "nsh/test";
import { chapter, initial } from "../../src/core/library";

const options = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  clock: {},
};

async function writing() {
  const data = initial();
  const b = data.books[0];
  b.volumeNames = ["第一卷", "间奏", "尾卷"];
  b.chapters = [
    { ...chapter(1), title: "第一章　序曲" },
    {
      ...chapter(9),
      title: "第九章 夜色",
      body: "夜色",
      history: ["旧稿"],
      rich: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "夜色", marks: [{ type: "bold" }] },
            ],
          },
        ],
      },
    },
    { ...chapter(4), body: "清晨" },
    { ...chapter(51), volume: "尾卷", body: "落日" },
  ];
  const raw = JSON.stringify(data);
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  return app;
}

test("从章中间新建只在当前卷末追加空白章，保留原文、周围富文本和重开位置", async () => {
  const app = await writing();
  await app.type("id:draft", "海风吹来");
  await app.keyboard.press("left");
  await app.keyboard.press("left");
  await app.press("新建章节");
  expect(app.value("id:chapterTitle")).toBe("第十章");
  expect(app.value("id:draft")).toBe("");
  await app.type("id:draft", "新稿");
  await app.waitFor("已保存");
  const b = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(b.index).toBe(3);
  expect(b.chapters.map((c: { body: string }) => c.body)).toEqual([
    "海风吹来",
    "夜色",
    "清晨",
    "新稿",
    "落日",
  ]);
  expect(b.chapters[1].history).toEqual(["旧稿"]);
  expect(b.chapters[1].rich.content[0].content[0].marks[0].type).toBe("bold");
  const next = await open("../../App.tsx", { ...options, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:chapterTitle")).toBe("第十章");
  expect(next.value("id:draft")).toBe("新稿");
  await next.press("id:chapter-0");
  expect(next.value("id:draft")).toBe("海风吹来");
});

test("点卷后新建选中空卷；选择其他章节后按该章节所在卷；卷内加号独立指定卷", async () => {
  const app = await writing();
  await app.press("间奏");
  expect(app.value("id:chapterTitle")).toBe("第一章　序曲");
  await app.press("新建章节");
  expect(app.value("id:chapterTitle")).toBe("第1章");
  expect(app.accessibility("id:chapter-3")?.selected).toBe(true);
  await app.type("id:draft", "间奏正文");
  await app.press("第一卷");
  await app.press("id:chapter-4");
  await app.press("新建章节");
  expect(app.value("id:chapterTitle")).toBe("第52章");
  await app.type("id:bookSearch", "第4章");
  await app.press("role:button[在卷中新建章节 · 第一卷]");
  expect(app.value("id:chapterTitle")).toBe("第十章");
  expect(app.value("id:bookSearch")).toBe("");
  expect(app.accessibility("id:chapter-3")?.selected).toBe(true);
  await app.waitFor("已保存");
  const b = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(b.index).toBe(3);
  expect(
    b.chapters.map(
      (c: { volume: string; title: string }) => c.volume + c.title,
    ),
  ).toEqual([
    "第一卷第一章　序曲",
    "第一卷第九章 夜色",
    "第一卷第4章",
    "第一卷第十章",
    "间奏第1章",
    "尾卷第51章",
    "尾卷第52章",
  ]);
  expect(b.chapters[4].body).toBe("间奏正文");
  expect(app.requests().length).toBe(0);
});
