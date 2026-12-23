import { initial, book } from "../../src/core/library";
import { open, test, expect } from "nsh/test";
for (const scenario of ["废稿", "编辑", "切书", "原样"])
  test("推荐确认与重开 " + scenario, async () => {
    const opts = { platform: "macos" as const, width: 1160, height: 850 };
    const lib = initial();
    const other = book(2);
    lib.books.push(other);
    const spark = (content: string, removed = false) => ({
      title: content,
      kind: "灵感" as const,
      content,
      removed,
    });
    other.cards.push(spark("旁书秘密"));
    for (let i = 0; i < 10; i++)
      lib.books[0].cards.push(spark("片段" + i + "潮".repeat(57) + "尾部秘密"));
    lib.books[0].cards.push(spark("废稿秘密", true));
    const raw = JSON.stringify(lib);
    const a = await open("../../App.tsx", {
      ...opts,
      storage: { "library.v1": raw, "library.v1.backup": raw },
      network: {
        "POST http://127.0.0.1:11434/api/generate": {
          body: { done:true,response: "#灯塔 潮声" },
        },
      },
    });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.type("id:draft", "保密正文");
    await a.press("工具");
    await a.type("id:localModel", "fixture");
    await a.press("参考与素材");
    await a.press("灵感卡");
    await a.press("每日推荐与速存");
    await a.type("id:spark", "#海港 晨雾");
    await a.press("保存灵感");
    await a.press("预览推荐输入");
    expect(a.requests().length).toBe(0);
    if (scenario === "切书") {
      await a.press("书架");
      await a.press("作品 2");
      await a.keyboard.press("mod+k");
      await a.type("id:globalQuery", "灵感素材");
      await a.keyboard.press("enter");
      await a.press("每日推荐与速存");
      expect(a.shows("确认本机推荐")).toBe(false);
      expect(a.requests().length).toBe(0);
      await a.press("预览推荐输入");
      await a.press("确认本机推荐");
      await a.waitFor("采纳到灵感输入框");
      expect(a.requests().length).toBe(1);
      expect(a.requests()[0].body!.includes("旁书秘密")).toBe(true);
      expect(a.requests()[0].body!.includes("晨雾")).toBe(false);
      return;
    }
    if (scenario !== "原样") {
      await a.press("#海港 晨雾");
      if (scenario === "废稿") await a.press("移至废稿");
      else {
        await a.clear("id:cardContent");
        await a.type("id:cardContent", "#海港 新雨");
        await a.press("返回列表");
      }
      await a.waitFor("已保存");
      const row = JSON.parse(a.storage()["library.v1"]).books[0].cards.at(-1);
      console.log(scenario, row);
      expect(
        scenario === "废稿" ? row.removed : row.content === "#海港 新雨",
      ).toBe(true);
      await a.press("确认本机推荐");
      await a.wait(80);
      console.log(
        "旧确认请求",
        a.requests().length,
        a.requests()[0]?.body?.includes("晨雾"),
      );
      expect(a.requests().length).toBe(0);
      await a.waitFor("作品或灵感已变化，请重新预览");
      expect(a.shows("确认本机推荐")).toBe(false);
      await a.press("预览推荐输入");
    }
    await a.press("确认本机推荐");
    await a.waitFor("采纳到灵感输入框");
    expect(a.requests()[0].body!.includes("保密正文")).toBe(false);
    const payload = a.requests()[0].body!;
    for (const hidden of ["旁书秘密", "废稿秘密", "尾部秘密", "片段0", "片段1"])
      expect(payload.includes(hidden)).toBe(false);
    for (let i = 3; i < 10; i++)
      expect(payload.includes("片段" + i)).toBe(true);
    expect(a.requests().length).toBe(1);
    expect(payload.includes("片段2")).toBe(scenario === "废稿");
    expect(payload.includes("#海港 晨雾")).toBe(scenario === "原样");
    expect(payload.includes("#海港 新雨")).toBe(scenario === "编辑");
    console.log(
      scenario,
      "有效请求",
      a.requests().length,
      scenario === "废稿" ? "仅片段2至9" : "片段3至9和当前灵感",
    );
    expect(a.value("id:spark")).toBe("");
    await a.press("采纳到灵感输入框");
    expect(a.value("id:spark")).toBe("#灯塔 潮声");
    await a.waitFor("标签 · 灯塔");
    await a.press("保存灵感");
    await a.waitFor("已保存");
    expect(a.value("id:draft")).toBe("保密正文");
    const store = a.storage();
    expect(JSON.parse(store["library.v1"]).books[0].cards.at(-1).tag).toBe(
      "灯塔",
    );
    const b = await open("../../App.tsx", { ...opts, storage: store });
    await b.waitFor("已保存");
    await b.keyboard.press("mod+k");
    await b.type("id:globalQuery", "灵感素材");
    await b.keyboard.press("enter");
    await b.press("role:button[#灯塔]");
    expect(b.shows("#海港 晨雾")).toBe(false);
    await b.press("#灯塔 潮声");
    await b.press("填入模型草稿");
    expect(b.value("id:modelDraft")).toBe("#灯塔 潮声");
    expect(b.requests().length).toBe(0);
  });
