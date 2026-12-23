import { open, test, expect } from "nsh/test";
test("世界设定类型与分组保存、查找、重开", async () => {
  const opts = { platform: "macos" as const, width: 756, height: 620 };
  let a = await open("../../App.tsx", opts);
  for (const round of [0, 1]) {
    await a.waitFor(round ? "已保存" : "尚未写入");
    await a.press("继续写作");
    await a.press("工具");
    await a.press("参考与素材");
    await a.press("设定卡");
    if (!round) {
      await a.press("新建卡片");
      await a.type("id:cardTitle", "孤岛");
      await a.type("id:cardContent", "合成设定");
      await a.type("id:worldGroup", "南海");
      await a.press("地理位置");
      await a.waitFor("已保存");
      const saved = a.storage()["library.v1"];
      expect(saved).toBe(a.storage()["library.v1.backup"]);
      console.log(JSON.parse(saved).books[0].cards);
      a = await open("../../App.tsx", { ...opts, storage: a.storage() });
    } else {
      await a.type("id:cardQuery", "南海");
      await a.press("孤岛");
      await a.waitFor("✓ 地理位置");
      expect(a.value("id:worldGroup")).toBe("南海");
      expect(a.value("id:cardContent")).toBe("合成设定");
      expect(a.requests().length).toBe(0);
    }
  }
});
