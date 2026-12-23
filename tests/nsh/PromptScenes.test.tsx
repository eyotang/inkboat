import { open, test, expect } from "nsh/test";
const opts = { width: 500, height: 475, platform: "macos" as const };
test("提示词场景保留变量，重开回填只替换一次，恢复默认不自动发送", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("id:sceneTools");
  await a.waitFor("17 个场景 · 110 段提示词");
  await a.press("编辑器-划词处理");
  await a.press("按人物口吻指令");
  await a.press("id:sceneExtras");
  const original = a.value("id:sceneText");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "{{人物}}");
  await a.press("保存修改");
  await a.waitFor("请保留变量 {{口吻}}");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "用{{人物}}的{{口吻}}改写");
  await a.press("保存修改");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("提示词管理");
  await b.press("id:sceneTools");
  await b.type("id:sceneSearch", "人物口吻");
  await b.press("编辑器-划词处理");
  await b.press("按人物口吻指令");
  await b.press("id:sceneExtras");
  expect(b.value("id:sceneText")).toBe("用{{人物}}的{{口吻}}改写");
  await b.press("填入模型草稿");
  await b.waitFor("请填写人物");
  await b.type("id:sceneVar0", "船长{{口吻}}");
  await b.type("id:sceneVar1", "方言");
  await b.press("填入模型草稿");
  expect(b.value("id:modelDraft")).toBe("用船长{{口吻}}的方言改写");
  await b.press("书架");
  await b.press("提示词管理");
  await b.press("编辑器-划词处理");
  await b.press("按人物口吻指令");
  await b.press("id:sceneExtras");
  await b.press("id:sceneResetPart");
  await b.press("确认恢复本段");
  expect(b.value("id:sceneText")).toBe(original);
  expect(b.requests().length).toBe(0);
});

for (const compatible of [false, true]) {
  test("温度带入自定义草稿和同一润色指令，保留原稿 " + compatible, async () => {
    const route =
      "POST http://127.0.0.1:11434/" +
      (compatible ? "v1/chat/completions" : "api/generate");
    const body = compatible
      ? { choices: [{ finish_reason: "stop", message: { content: "试读" } }] }
      : { done: true, response: "试读" };
    const a = await open("../../App.tsx", {
      ...opts,
      network: { [route]: { body } },
    });
    await a.waitFor("尚未写入");
    await a.press("提示词管理");
    await a.press("编辑器-划词处理");
    await a.press("润色指令");
    await a.press("id:sceneExtras");
    await a.clear("id:sceneTemp");
    await a.type("id:sceneTemp", "2.1");
    await a.press("保存修改");
    await a.waitFor("请输入 0 到 2 之间的温度");
    await a.clear("id:sceneTemp");
    await a.type("id:sceneTemp", "0");
    await a.press("保存修改");
    await a.waitFor("已保存");
    await a.press("填入模型草稿");
    await a.type("id:localModel", compatible ? "[v1] test" : "test");
    await a.type("id:modelDraft", "甲来信");
    expect(a.requests().length).toBe(0);
    await a.press("自定义");
    await a.waitFor("试读");
    const request = JSON.parse(a.requests()[0].body!);
    expect(
      compatible ? request.temperature : request.options?.temperature,
    ).toBe(0);
    expect(a.requests()[0].body!.includes("甲来信")).toBe(true);
    await a.press("润色");
    await a.waitFor("已保存");
    const normal = JSON.parse(a.requests()[1].body!);
    expect(compatible ? normal.temperature : normal.options?.temperature).toBe(
      0,
    );
    expect(
      JSON.parse(a.storage()["library.v1"]!).books[0].chapters[0].body,
    ).toBe("");
  });
}
