import { open, test, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1200, height: 1000 };
test("新建空分组，冲突保护，改名与重开", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("管理书架");
  await app.type("id:shelfGroup", "海风");
  await app.press("创建空分组");
  await app.type("id:shelfGroup", "夜航");
  await app.press("加入分组");
  await app.press("筛选 · 夜航");
  await app.type("id:shelfGroup", "海风");
  await app.press("改名 · 夜航");
  await app.waitFor("请输入未使用的组名");
  await app.clear("id:shelfGroup");
  await app.type("id:shelfGroup", "航海");
  await app.press("改名 · 夜航");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("管理书架");
  await next.waitFor("当前作品分组 · 航海");
  await next.press("筛选 · 海风");
  expect(next.shows("筛选 · 夜航")).toBe(false);
});
test("跨卷拖到空卷保留原空卷和当前稿", async () => {
  const raw = JSON.stringify({
    index: 0,
    books: [
      {
        index: 0,
        name: "书",
        notes: "",
        volumeNames: ["原卷", "目标"],
        chapters: [
          { title: "章", volume: "原卷", body: "原文", history: ["历史"] },
        ],
      },
    ],
  });
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("工具");
  await app.press("拖动卷章排序");
  await app.drag("id:order-c-0", "id:order-v-1");
  await app.waitFor("已移至目标卷末尾");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("原文");
  await next.press("工具");
  await next.waitFor("在空卷新建章节 · 原卷");
  const b = JSON.parse(next.storage()["library.v1"]).books[0];
  expect(b.chapters[0].volume).toBe("目标");
  expect(b.chapters[0].history[0]).toBe("历史");
});
