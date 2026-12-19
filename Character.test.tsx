import { open, test, expect } from "nsh/test";
import { initial } from "./src/core/library";
test("同名书角色资料分开、按别名找回", async () => {
  const lib = initial();
  lib.books[0].name = "海风";
  lib.books.push({ ...initial().books[0], name: "海风", localBookId: 2 });
  lib.lastBookId = 2;
  const raw = JSON.stringify(lib);
  const opts = { width: 756, height: 760, platform: "macos" as const };
  let a = await open("./App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  for (const phase of [0, 1]) {
    await a.waitFor("已保存");
    await a.waitFor("海风 #1");
    await a.waitFor("海风 #2");
    await a.press("继续写作");
    await a.press("工具");
    await a.press("参考与素材");
    await a.press("角色卡");
    if (!phase) {
      await a.press("新建卡片");
      await a.type("id:cardTitle", "船长");
      await a.type("id:cardContent", "旧文");
      await a.press("角色资料");
      await a.press("反派");
      await a.press("其他");
      await a.type("id:profile-group", "船队");
      await a.type("id:profile-tags", "潮、雾");
      await a.type("id:profile-age", "廿一");
      await a.type("id:aliases", "小岚、阿蓝");
      for (const key of [
        "appearance",
        "personality",
        "background",
        "voice",
        "ability",
      ])
        await a.type("id:profile-" + key, "甲" + key);
      await a.waitFor("已保存");
      const books = JSON.parse(a.storage()["library.v1"]).books;
      console.log(books[0].cards);
      expect(books[1].cards.length).toBe(0);
      const card = books[0].cards[0];
      expect(card.content).toBe("旧文");
      expect(card.character.aliases[1]).toBe("阿蓝");
      expect(card.character.role).toBe(2);
      for (const k of [
        "appearance",
        "personality",
        "background",
        "voice",
        "ability",
      ])
        expect(card.character[k]).toBe("甲" + k);
      a = await open("./App.tsx", { ...opts, storage: a.storage() });
    } else {
      await a.type("id:cardQuery", "阿蓝");
      await a.press("船长");
      await a.press("角色资料");
      await a.waitFor("✓ 反派");
      await a.waitFor("✓ 其他");
      expect(a.value("id:profile-group")).toBe("船队");
      expect(a.value("id:profile-tags")).toBe("潮、雾");
      expect(a.value("id:profile-age")).toBe("廿一");
      expect(a.requests().length).toBe(0);
    }
  }
});
