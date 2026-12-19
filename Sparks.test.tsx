import { open, test, expect } from "nsh/test";
test("每日采纳不写正文，标签精确筛选与重开", async () => {
  const opts = { platform: "macos" as const, width: 1160, height: 850 };
  const a = await open("./App.tsx", {
    ...opts,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { response: "#灯塔 潮声" },
      },
    },
  });
  await a.waitFor("尚未写入");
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
  await a.press("确认本机推荐");
  await a.waitFor("采纳到灵感输入框");
  expect(a.requests()[0].body!.includes("保密正文")).toBe(false);
  expect(a.value("id:spark")).toBe("");
  await a.press("采纳到灵感输入框");
  expect(a.value("id:spark")).toBe("#灯塔 潮声");
  await a.waitFor("标签 · 灯塔");
  await a.press("保存灵感");
  await a.waitFor("已保存");
  expect(a.value("id:draft")).toBe("保密正文");
  const store = a.storage();
  expect(JSON.parse(store["library.v1"]).books[0].cards[1].tag).toBe("灯塔");
  const b = await open("./App.tsx", { ...opts, storage: store });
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
