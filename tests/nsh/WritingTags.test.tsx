import { expect, open, test } from "nsh/test";
import { profileDefaults } from "../../src/core/bookProfile";
import { initial, type Library } from "../../src/core/library";

async function desk(data: Library) {
  const a = await open("../../App.tsx", {
    width: 1440,
    height: 900,
    platform: "macos",
    network: {},
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}

test("新书标签随窗口收放，长书名与标签不挤出字数栏", async () => {
  const data = initial(),
    b = data.books[0];
  b.name = "落潮以后".repeat(18);
  b.profile = profileDefaults();
  const a = await desk(data);
  await a.waitFor("系统");
  await a.waitFor("腹黑");
  for (const width of [1440, 1080, 1079, 850, 809, 1440]) {
    await a.setViewport(width, 740);
    const count = width >= 1080 ? 2 : width >= 850 ? 1 : 0;
    expect(a.shows("id:writingTag-1")).toBe(count === 2);
    expect(a.shows("id:writingTag-0")).toBe(count > 0);
    if (!count) continue;
    const end = a.layout("id:writingTag-" + (count - 1))!;
    const stats = a.layout("本章 0 字 · 全书 0 字")!;
    expect(end.clipped).toBe(false);
    expect(end.x + end.width < stats.x).toBe(true);
    expect(stats.x + stats.width <= width).toBe(true);
  }
  expect(a.requests().length).toBe(0);
});

test("无标签旧稿从题材和叙述人称取值，书架分组不冒充题材", async () => {
  const data = initial(),
    b = data.books[0];
  b.name = "远行";
  b.originalGroup = "搁置中的作品";
  b.profile = {
    ...profileDefaults(),
    category: "历史古代",
    perspective: "first",
    tags: [],
  };
  const a = await desk(data);
  await a.waitFor("历史古代");
  await a.waitFor("第一人称");
  expect(a.texts().includes(b.originalGroup)).toBe(false);
  delete b.profile;
  const old = await desk(data);
  await old.waitFor("未分类");
  expect(old.shows("id:writingTag-1")).toBe(false);
});
