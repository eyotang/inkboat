import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
for (const width of [756, 500])
  for (const theme of ["light", "dark"] as const)
    for (const count of [0, 16]) {
      test("灵感滚动 " + width + " " + theme + " " + count, async () => {
        const data = initial();
        data.preferences.theme = theme;
        for (let i = 1; i <= count; i++)
          data.books[0].cards.push({
            kind: "灵感",
            title: "合成素材" + i,
            content: "#海港 潮声" + i,
            removed: false,
          });
        const raw = JSON.stringify(data);
        const opts = { width, height: 475, platform: "macos" as const };
        const a = await open("../../App.tsx", {
          ...opts,
          storage: { "library.v1": raw, "library.v1.backup": raw },
        });
        await a.waitFor("已保存");
        await a.keyboard.press("mod+k");
        await a.type("id:globalQuery", "灵感素材");
        await a.keyboard.press("enter");
        const hit = async (label: string) => {
          await a.wait(25);
          console.log(label, a.layout(label));
          expect(a.layout(label)?.clipped).toBe(false);
          await a.press(label);
        };
        await hit("查看全库灵感");
        await hit("只看本书");
        await a.scroll("id:cardScroll", 170);
        if (count) await hit("role:button[#海港]");
        await hit("每日推荐与速存");
        await a.scroll("id:cardScroll", count ? 80 : 158);
        await a.type("id:spark", "#航线 末张速存");
        await hit("保存灵感");
        await a.scroll("id:cardScroll", 2000);
        await hit("#航线 末张速存");
        expect(a.value("id:cardContent")).toBe("#航线 末张速存");
        await a.scroll("id:cardScroll", -2000);
        await hit("收起参考");
        await a.type("id:draft", "合成续写");
        await a.waitFor("已保存");
        expect(a.requests().length).toBe(0);
        const saved = JSON.parse(a.storage()["library.v1"]);
        expect(saved.books[0].cards.length).toBe(count + 1);
        const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
        await cold.waitFor("已保存");
        await cold.press("继续写作");
        expect(cold.value("id:draft")).toBe("合成续写");
      });
    }
