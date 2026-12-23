import { open, test, expect } from "nsh/test";
const opts = { width: 1100, height: 880, platform: "macos" as const };
test("本机分场景模型重开、变更重新核对、确认前不发", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "chat-a");
  await a.press("场景模型");
  await a.press("为写作对话记住当前模型");
  await a.waitFor("写作对话 · chat-a 已记住");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "合成答复" },
      },
    },
  });
  await b.waitFor("尚未写入");
  await b.press("继续写作");
  await b.press("工具");
  await b.type("id:localModel", "chat-b");
  await b.press("场景模型");
  await b.press("拆解与写作对话");
  await b.type("id:studioQuestion", "合成问题");
  await b.press("预览对话输入");
  expect(b.texts().some((t) => t.includes("11434 · chat-a"))).toBe(true);
  await b.press("清除写作对话模型");
  await b.waitFor("写作对话 · 跟随当前模型 已清除");
  await b.press("确认本机生成");
  await b.waitFor("输入已变化，请重新核对");
  expect(b.requests().length).toBe(0);
  await b.press("确认本机生成");
  await b.waitFor("合成答复");
  expect(JSON.parse(b.requests()[0].body!).model).toBe("chat-b");
  expect(b.requests().length).toBe(1);
});
test("工作流配置暂存重开，场景模型及可选字段保真", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "model.local.scene.plan": "plan-a" },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("四步工作流建书");
  await a.press("新建工作流草稿");
  await a.type("id:plan-direction", "冒险");
  await a.type("id:plan-idea", "灯塔");
  await a.press("下一步");
  await a.press("id:plan-choice-platform-起点中文网");
  await a.press("id:plan-choice-reader-女频");
  await a.press("id:plan-choice-genre-悬疑");
  const fields = {
    title: "古港",
    tags: "岛屿",
    targetWords: "十万",
    chapterTargetWords: "二千",
    protagonist: "船长",
    storyPerspective: "第一人称",
    sellingPoint: "闭环",
  };
  for (const [k, v] of Object.entries(fields)) await a.type("id:plan-" + k, v);
  await a.press("下一步");
  await a.press("暂存并收起");
  await a.waitFor("已保存");
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("工具");
  await b.press("四步工作流建书");
  await b.press("续跑 1 · 灯塔");
  await b.press("预览本步生成输入");
  await b.waitFor("本次模型 · plan-a");
  const input = b.texts().find((t) => t.includes("平台 起点中文网")) ?? "";
  expect(input.includes("平台 起点中文网")).toBe(true);
  for (const v of [...Object.values(fields), "女频", "悬疑"])
    expect(input.includes(v)).toBe(true);
  expect(a.requests().length + b.requests().length).toBe(0);
});
