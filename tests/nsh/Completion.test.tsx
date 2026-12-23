import { test, open, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 900 };
const route = "POST http://127.0.0.1:11434/api/generate";
for (const state of [
  { done: true, done_reason: "length" },
  { done: false },
  { done: true, error: "中途失败" },
  {},
]) {
  test("原生回答结束状态 " + JSON.stringify(state), async () => {
    let n = 0;
    const a = await open("../../App.tsx", {
      ...opts,
      network: {
        [route]: () => ({
          body:
            ++n === 1
              ? { response: "截断残答", ...state }
              : { response: "正常回答", done: true, done_reason: "stop" },
        }),
      },
    });
    await a.waitFor("尚未写入");
    await a.press("继续写作");
    await a.type("id:draft", "合成正文");
    await a.press("工具");
    await a.type("id:localModel", "fixture");
    await a.press("拆解与写作对话");
    await a.type("id:studioQuestion", "原问题");
    await a.press("预览对话输入");
    await a.press("确认本机生成");
    await a.wait(380);
    const owner = JSON.parse(a.storage()["library.v1"]).books[0];
    console.log(
      state,
      "问题",
      a.value("id:studioQuestion"),
      "历史",
      owner.runs,
      "采纳",
      a.shows("留作灵感卡"),
    );
    expect(owner.runs.length).toBe(0);
    expect(a.shows("留作灵感卡")).toBe(false);
    expect(a.value("id:studioQuestion")).toBe("原问题");
    await a.press("确认本机生成");
    await a.waitFor("正常回答");
    await a.waitFor("已保存");
    expect(a.requests().length).toBe(2);
    expect(a.requests()[1].body!.includes("截断残答")).toBe(false);
    const cold = await open("../../App.tsx", {
      ...opts,
      storage: a.storage(),
      network: { [route]: { body: { response: "次答", done: true } } },
    });
    await cold.waitFor("已保存");
    await cold.press("继续写作");
    expect(cold.value("id:draft")).toBe("合成正文");
    await cold.press("工具");
    await cold.type("id:localModel", "fixture");
    await cold.press("拆解与写作对话");
    await cold.type("id:studioQuestion", "次问");
    await cold.press("预览对话输入");
    await cold.press("确认本机生成");
    await cold.waitFor("次答");
    await cold.waitFor("已保存");
    console.log("重开次问", cold.requests()[0].body);
    expect(cold.requests()[0].body!.includes("正常回答")).toBe(true);
    expect(cold.requests()[0].body!.includes("截断残答")).toBe(false);
    const rows = JSON.parse(cold.storage()["library.v1"]).books[0].runs;
    expect(rows.length).toBe(2);
    expect(rows.some((r: any) => r.applied)).toBe(false);
  });
}
test("原生流式截断拒绝 Tab，正常重试可采纳", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    network: {
      [route]: () => ({
        body:
          '{"response":"潮","done":false}\n' +
          JSON.stringify({
            response: "声",
            done: true,
            done_reason: ++n === 1 ? "length" : "stop",
          }) +
          "\n",
      }),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "原稿");
  await a.keyboard.press("mod+shift+/");
  await a.type("id:localModel", "fixture");
  await a.press("生成流式续写");
  await a.wait(350);
  console.log("截断可采纳", a.shows("Tab 采纳续写"));
  await a.keyboard.press("tab");
  await a.waitFor("已保存");
  const owner = JSON.parse(a.storage()["library.v1"]).books[0];
  console.log("Tab 后", owner.chapters[0].body, owner.runs);
  expect(owner.runs.length).toBe(0);
  expect(owner.chapters[0].body).toBe("原稿");
  await a.press("生成流式续写");
  await a.waitFor("Tab 采纳续写");
  await a.keyboard.press("tab");
  await a.waitFor("已保存");
  const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  expect(cold.value("id:draft")).toBe("原稿潮声");
});
