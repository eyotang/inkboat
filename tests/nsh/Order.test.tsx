import { open, expect, test } from "nsh/test";
test("拖动章节与空卷，当前稿随章移动后重启", async () => {
  const raw = JSON.stringify({
    books: [
      {
        name: "新书",
        notes: "",
        index: 0,
        volumeNames: ["甲", "空", "乙"],
        chapters: ["一", "二", "三"].map((title, i) => ({
          volume: i === 2 ? "乙" : "甲",
          title,
          body: title + "的正文",
          history: [],
        })),
      },
    ],
    index: 0,
  });
  const app = await open("../../App.tsx", {
    width: 1200,
    height: 1100,
    platform: "macos",
    storage: { "library.v1": raw },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("工具");
  await app.press("拖动卷章排序");
  await app.drag("id:order-c-0", "id:order-c-1");
  await app.waitFor("顺序已调整");
  await app.waitFor("已保存");
  await app.drag("id:order-v-1", "id:order-v-0");
  await app.waitFor("已保存");
  const saved = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(saved.volumeNames.join(",")).toBe("空,甲,乙");
  expect(saved.chapters.map((x: any) => x.title).join(",")).toBe("二,一,三");
  const next = await open("../../App.tsx", { width: 1200, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("一的正文");
});
test("主题、正文字数偏好与全屏专注", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1120,
    height: 800,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "甲 乙");
  await app.press("工具");
  await app.press("浅色");
  await app.waitFor("外观 · 浅色");
  await app.press("编辑字数 · 忽略空白");
  await app.waitFor("本章 3 字 · 全书 3 字");
  await app.press("全屏专注");
  await app.waitFor("退出专注");
  await app.press("退出专注");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    width: 1120,
    platform: "macos",
    storage: app.storage(),
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("本章 3 字 · 全书 3 字");
  await next.press("工具");
  await next.waitFor("外观 · 浅色");
  await next.press("跟随系统");
  await next.waitFor("外观 · 跟随系统");
});
test("日历日期、范围、构成与趋势，分项目标异常输入和重开", async () => {
  const now = new Date();
  const day = now.getDate();
  const date =
    now.getFullYear() +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(day).padStart(2, "0");
  const raw = JSON.stringify({
    books: [3, 5].map((n, i) => ({
      name: "第" + i + "部",
      notes: "",
      index: 0,
      chapters: [
        {
          title: "第一章",
          body: "",
          history: [],
          days: { [date]: n },
          aiDays: { [date]: i + 1 },
        },
      ],
    })),
    index: 0,
  });
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1140,
    height: 810,
    storage: { "library.v1": raw },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("工具");
  await app.waitFor("今日概览 · 共 8 字");
  await app.waitFor("今日手写输入 0 · 粘贴 0 · 来源未明 5");
  await app.press("30 天");
  await app.waitFor("近 30 天 · 其他输入 5 · 模型采纳 3");
  await app.press("范围 · 全部");
  await app.waitFor("近 30 天 · 其他输入 2 · 模型采纳 1");
  await app.press("上月");
  await app.press("下月");
  await app.press("id:calendar-" + day);
  await app.waitFor(
    now.getFullYear() +
      " 年 " +
      (now.getMonth() + 1) +
      " 月 " +
      day +
      " 日 · 其他输入 2 · 模型采纳 1",
  );
  await app.type("id:aiDaily", "0");
  await app.press("应用目标和份数");
  await app.waitFor("请输入正整数，备份份数最多 100");
  await app.type("id:aiDaily", "600");
  await app.type("id:otherDaily", "900");
  await app.press("应用目标和份数");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { width: 1160, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.waitFor("模型采纳 3 / 600 字 · 占比 38%");
  await next.waitFor("其他输入 5 / 900 字 · 占比 63%");
});
