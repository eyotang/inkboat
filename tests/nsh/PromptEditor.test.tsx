import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { baseOf } from "../../src/core/prompts/markdown";

const opts = { width: 1512, height: 875, platform: "macos" as const };

test("提示词编辑器按原版显示 56vh 正文，拖动改变高度，关闭时保留未提交的文本", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("id:scene-editor-autocomplete");
  await a.press("id:scenePreview-system");
  const rect = a.layout("id:sceneText")!;
  expect(rect.width).toBe(830);
  expect(rect.height).toBe(490);
  expect(rect.clipped).toBe(false);
  await a.drag("id:sceneResize", { y: -85 });
  expect(a.layout("id:sceneText")!.height < rect.height - 30).toBe(true);
  const original = a.value("id:sceneText");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "海雾散尽。");
  await a.press("id:sceneClose");
  await a.waitFor("继续编辑");
  await a.keyboard.press("escape");
  expect(a.value("id:sceneText")).toBe("海雾散尽。");
  await a.press("id:sceneCancel");
  await a.press("放弃修改");
  await a.press("id:scenePreview-system");
  expect(a.value("id:sceneText")).toBe(original);
  await a.press("id:sceneCancel");
  expect(a.shows("id:sceneText")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("对照新版只替换文本，取消后版本保持，确认保存后保留独立温度", async () => {
  const d = initial(),
    key = "editor-selection.polish";
  const before = "让钟声晚一拍。";
  d.promptEdits[key] = { text: before, temperature: 0, base: "old" };
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(d) },
  });
  const read = () => JSON.parse(a.storage()["library.v1"]).promptEdits[key];
  await a.waitFor("已保存");
  await a.press("提示词管理");
  await a.press("id:scene-editor-selection");
  await a.press("id:scenePreview-polish");
  await a.press("id:sceneCompare");
  const text = a.value("id:sceneDefault")!;
  expect(text.includes("网文主编")).toBe(true);
  expect(a.layout("id:sceneDefault")!.width).toBe(409);
  await a.press("id:sceneUseNew");
  expect(a.value("id:sceneText")).toBe(text);
  expect(read().text).toBe(before);
  await a.press("id:sceneCancel");
  await a.press("放弃修改");
  expect(read().base).toBe("old");
  await a.press("id:scenePreview-polish");
  await a.press("id:sceneCompare");
  await a.setViewport(500, 475);
  expect(a.layout("id:sceneText")!.width).toBe(430);
  expect(a.layout("id:sceneSave")!.clipped).toBe(false);
  await a.press("id:sceneUseNew");
  await a.press("id:sceneSave");
  await a.waitUntil(() => !a.shows("id:sceneText"));
  expect(read().text).toBe(text);
  expect(read().temperature).toBe(0);
  expect(read().base).toBe(baseOf(text));
  expect(a.requests().length).toBe(0);
});

test("保留变量的提示词才可通过保存快捷键关闭，重开后仅读取模板", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("id:scene-editor-selection");
  await a.press("id:scenePreview-voice");
  await a.waitFor("程序运行时代入，请保留。");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "模仿{{人物}}的");
  await a.keyboard.press("mod+s");
  await a.waitFor("请保留变量 {{口吻}}");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "模仿{{人物}}的{{口吻}}");
  await a.press("id:sceneExtras");
  await a.type("id:sceneVar0", "兰舟");
  await a.keyboard.press("mod+s");
  await a.waitUntil(() => !a.shows("id:sceneText"));
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.promptEdits["editor-selection.voice"].text).toBe(
    "模仿{{人物}}的{{口吻}}",
  );
  expect(JSON.stringify(saved).includes("兰舟")).toBe(false);
  await a.press("id:scenePreview-voice");
  await a.press("id:sceneExtras");
  expect(a.value("id:sceneVar0")).toBe("");
  expect(a.requests().length).toBe(0);
});

test("已有模型草稿时需二次确认，取消和快捷键不能覆盖提示词或草稿", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    width: 500,
    height: 475,
    storage: { "library.v1": JSON.stringify(initial()) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:modelDraft", "码头传来钟声");
  await a.press("书架");
  await a.press("提示词管理");
  await a.press("id:scene-editor-autocomplete");
  await a.press("id:scenePreview-nextBeat");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "灯塔忽然暗了");
  await a.press("id:sceneExtras");
  await a.press("填入模型草稿");
  expect(a.layout("确认替换模型草稿")?.clipped).toBe(false);
  await a.keyboard.press("mod+s");
  await a.press("取消替换");
  await a.press("填入模型草稿");
  await a.waitFor("确认替换模型草稿");
  await a.press("确认替换模型草稿");
  expect(a.value("id:modelDraft")).toBe("灯塔忽然暗了");
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.promptEdits["editor-autocomplete.nextBeat"]).toBe(undefined);
  expect(a.requests().length).toBe(0);
});
