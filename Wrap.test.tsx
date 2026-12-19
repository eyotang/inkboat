import { test, expect, open } from "nsh/test";
test("756×475 空查询首尾真实顺序，手动滚动后环绕与回车，重启复测", async () => {
  const books = ["隔离起点", "海潮独立"].map((name, i) => ({
    name,
    localBookId: i ? 74 : 23,
    index: 0,
    notes: "",
    chapters: [
      { title: "渡口", body: i ? "海潮正文74" : "独立正文23", history: [] },
    ],
  }));
  let storage: Record<string, string> = {
    "library.v1": JSON.stringify({ books, index: 0 }),
  };
  for (let round = 1; round <= 2; round++) {
    const a = await open("./App.tsx", {
      width: 756,
      height: 475,
      platform: "macos",
      storage,
    });
    const check = async (name: string) => {
      await a.wait(60);
      const frame = a.layout("› " + name);
      console.log(round, name, frame);
      expect(frame?.clipped).toBe(false);
    };
    await a.waitFor("已保存");
    await a.keyboard.press("mod+k");
    await check("功能 · 首页");
    await a.keyboard.press("up");
    await check("作品 · 海潮独立 #74");
    await a.scroll("› 作品 · 海潮独立 #74", -10);
    await a.scroll("› 作品 · 海潮独立 #74", 1200);
    await a.keyboard.press("down");
    await check("功能 · 首页");
    await a.keyboard.press("up");
    await a.keyboard.press("up");
    await check("作品 · 隔离起点 #23");
    await a.keyboard.press("up");
    await check("功能 · Agent 写作");
    await a.keyboard.press("enter");
    await a.waitFor("新对话");
    await a.keyboard.press("escape");
    await a.keyboard.press("mod+k");
    await a.keyboard.press("up");
    await a.keyboard.press("up");
    await check("作品 · 隔离起点 #23");
    await a.keyboard.press("enter");
    await a.waitFor("独立正文23");
    await a.waitFor("已保存");
    storage = a.storage();
  }
});
