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
test("按别名和分组找同名资源，只发送选中卡一次", async () => {
  const lib = initial();
  lib.books[0].cards = ["北岸", "南岸"].map((group) => ({
    kind: "角色",
    title: "船长",
    content: group + "档案",
    character: { group, aliases: [group + "小名"], voice: group + "口吻" },
    removed: false,
  }));
  const raw = JSON.stringify(lib);
  const a = await open("./App.tsx", {
    platform: "macos",
    width: 756,
    height: 760,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "答复" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("拆解与写作对话");
  await a.press("记忆、故事状态与写作资源");
  await a.type("id:resourceQuery", "南岸小名");
  expect(a.shows("带入资源 · 船长 · 角色 1 · 北岸")).toBe(false);
  await a.press("带入资源 · 船长 · 角色 2 · 南岸");
  await a.clear("id:resourceQuery");
  await a.type("id:resourceQuery", "北岸");
  await a.waitFor("移除资源 · 船长 · 角色 2 · 南岸");
  await a.type("id:studioQuestion", "第一问");
  await a.press("预览对话输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机生成");
  await a.waitFor("答复");
  await a.waitFor("已保存");
  const body = a.requests()[0].body!;
  console.log(body);
  expect(body.includes("北岸")).toBe(false);
  expect(body.includes("南岸口吻")).toBe(true);
  await a.type("id:studioQuestion", "第二问");
  await a.press("预览对话输入");
  await a.press("确认本机生成");
  await a.waitFor("已保存");
  expect(a.requests()[1].body!.includes("南岸")).toBe(false);
});
