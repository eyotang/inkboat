import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";

const opts = { width: 500, height: 475, platform: "macos" as const };
const key = "editor-selection.polish";
const file = [
  "---",
  "id: editor-selection",
  "base: polish=old",
  "---",
  "",
  "## 润色指令",
  "",
  "温度：0",
  "",
  "引用作品里的灯塔作为意象。",
  "",
].join("\n");
test("导入提示词先核对差异，可取消；版本落后时对比，并保留其他场景修改", async () => {
  const data = initial();
  data.promptEdits["editor-autocomplete.nextBeat"] = {
    text: "旧指令",
    temperature: 0.6,
  };
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  const read = () => JSON.parse(a.storage()["library.v1"]).promptEdits;
  await a.waitFor("已保存");
  await a.press("提示词管理");
  await a.press("id:sceneTools");
  a.onPick(() => [
    { name: "划词处理.md", data: new TextEncoder().encode(file) },
  ]);
  await a.press("导入 Markdown");
  await a.waitFor("导入提示词 · 编辑器-划词处理");
  expect(a.layout("确认导入")?.clipped).toBe(false);
  await a.press("取消导入");
  expect(read()[key]).toBe(undefined);
  await a.press("导入 Markdown");
  await a.press("确认导入");
  await a.waitFor("已保存");
  expect(read()[key].temperature).toBe(0);
  expect(read()[key].text).toBe("引用作品里的灯塔作为意象。");
  expect(read()["editor-autocomplete.nextBeat"].text).toBe("旧指令");
  await a.press("默认值已更新，对比新版");
  expect(a.value("id:sceneText")).toBe(read()[key].text);
  const defaultText = a.value("id:sceneDefault");
  expect(defaultText?.includes("网文主编")).toBe(true);
  expect(a.layout("id:sceneSave")?.clipped).toBe(false);
  await a.press("id:sceneExtras");
  await a.press("采用默认值");
  expect(a.value("id:sceneText")).toBe(defaultText);
  await a.press("返回场景");
  await a.press("继续编辑");
  expect(read()[key].text).toBe("引用作品里的灯塔作为意象。");
  await a.press("保存修改");
  await a.waitFor("已保存");
  await a.press("返回场景");
  expect(read()[key]).toBe(undefined);
  expect(a.requests().length).toBe(0);
});
test("筛选已修改、复制场景、确认整组重置，其他场景保持不变", async () => {
  const data = initial();
  data.promptEdits[key] = { text: "只用短句", temperature: 0.4 };
  data.promptEdits["editor-selection.expand"] = {
    text: "慢节奏描写",
    temperature: 1.15,
  };
  data.promptEdits["editor-autocomplete.nextBeat"] = {
    text: "换个动作",
    temperature: 0.6,
  };
  const a = await open("../../App.tsx", {
    ...opts,
    width: 1220,
    height: 780,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("提示词管理");
  await a.press("id:sceneTools");
  await a.press("仅看已修改");
  expect(a.shows("id:scene-miaobi")).toBe(false);
  await a.press("编辑器-划词处理");
  await a.press("复制 Markdown");
  expect(a.clipboard()?.includes("id: editor-selection")).toBe(true);
  expect(a.clipboard()?.includes("慢节奏描写")).toBe(true);
  await a.press("id:sceneReset");
  await a.press("id:sceneResetCancel");
  await a.press("id:sceneReset");
  await a.press("id:sceneResetConfirm");
  await a.waitFor("已保存");
  expect(a.shows("id:scene-editor-selection")).toBe(false);
  expect(a.shows("id:scene-editor-autocomplete")).toBe(true);
  const edits = JSON.parse(a.storage()["library.v1"]).promptEdits;
  expect(Object.keys(edits).length).toBe(1);
  expect(edits["editor-autocomplete.nextBeat"].text).toBe("换个动作");
  expect(a.requests().length).toBe(0);
});
test("预览内容能进入编辑，窄窗与宽窗切换保留草稿，取消编辑不写入", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("编辑器-续写补全");
  await a.press("id:scenePreview-nextBeat");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "待确认");
  await a.press("id:sceneCompare");
  for (const width of [1220, 500]) {
    await a.setViewport(width, width > 800 ? 800 : 475);
    expect(a.value("id:sceneText")).toBe("待确认");
    expect(a.layout("id:sceneSave")?.clipped).toBe(false);
  }
  await a.press("id:sceneCancel");
  await a.press("放弃修改");
  await a.press("整拍续写要求");
  expect(a.value("id:sceneText")?.includes("待确认")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("按 0.05 步长调整并保存温度，重进编辑器仍能读取", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("编辑器-续写补全");
  await a.setViewport(1220, 850);
  expect(a.layout("id:sceneSlider-nextBeat")?.clipped).toBe(false);
  await a.press("role:button[调高整拍续写要求温度]");
  await a.waitFor("已保存");
  const temp = JSON.parse(a.storage()["library.v1"]).promptEdits[
    "editor-autocomplete.nextBeat"
  ].temperature;
  expect(temp).toBe(0.85);
  await a.press("整拍续写要求");
  await a.press("id:sceneExtras");
  expect(a.value("id:sceneTemp")).toBe(String(temp));
  expect(a.requests().length).toBe(0);
});
test("按 Esc 不会丢失待确认的修改，切换搜索仍可继续", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("提示词管理");
  await a.press("编辑器-划词处理");
  await a.press("润色指令");
  await a.clear("id:sceneText");
  await a.type("id:sceneText", "海边");
  await a.keyboard.press("escape");
  expect(a.value("id:sceneText")).toBe("海边");
  await a.press("继续编辑");
  await a.press("id:sceneExtras");
  await a.press("保存修改");
  await a.waitFor("已保存");
  await a.press("返回场景");
  await a.press("id:sceneTools");
  await a.type("id:sceneSearch", "海边");
  expect(a.shows("id:scene-editor-selection")).toBe(true);
  expect(a.requests().length).toBe(0);
});
