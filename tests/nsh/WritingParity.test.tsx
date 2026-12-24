import { expect, open, test } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

async function desk(two = false) {
  const data = initial(),
    b = data.books[0];
  b.name = "归墟之上";
  if (two) b.chapters.push(chapter(2));
  data.preferences.theme = "light";
  const a = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    network: {},
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}

test("空白首章位置、目录与右栏尺寸对齐，输入法组词不会触发退出或切换面板", async () => {
  const a = await desk();
  const near = (
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const rect = a.layout(name)!;
    console.log(name, rect);
    expect(rect.clipped).toBe(false);
    for (const delta of [
      rect.x - x,
      rect.y - y,
      rect.width - width,
      rect.height - height,
    ])
      expect(Math.abs(delta) <= 1).toBe(true);
  };
  expect(a.value("id:chapterTitle")).toBe("第1章");
  expect(a.value("id:draft")).toBe("");
  near("id:writingDirectory", 0, 56, 280, 724);
  near("id:chapter-0", 0, 235, 279, 40);
  near("id:chapterTitle", 503, 136, 430, 28);
  near("role:button[全屏]", 773, 62, 52, 28);
  near("id:rail-妙笔", 1169, 64, 47, 42);
  near("id:rail-灵感", 1169, 536, 47, 42);
  const hint = a.layout("id:emptyDraftHint")!,
    draft = a.layout("id:draft")!;
  expect(hint.x - draft.x).toBe(32);
  expect(hint.y).toBe(draft.y);
  expect(a.shows("本章 0 字 · 全书 0 字")).toBe(true);
  expect(a.shows("计划：剩 4,000 字")).toBe(true);
  await a.compose("id:draft", "gui");
  expect(a.shows("id:emptyDraftHint")).toBe(false);
  expect(a.enabled("id:writingExit")).toBe(false);
  expect(a.enabled("role:button[书架]")).toBe(false);
  expect(a.enabled("id:completionStatus")).toBe(false);
  await a.press("id:rail-妙笔");
  expect(a.shows("id:writingPanel")).toBe(false);
  await a.compose("id:draft", "");
  await a.press("字体");
  await a.press("首行缩进");
  await a.press("完成");
  expect(a.layout("id:emptyDraftHint")!.x).toBe(draft.x);
  await a.type("text:开始创作，或按快捷键召唤 AI...", "归");
  expect(a.shows("id:emptyDraftHint")).toBe(false);
  await a.press("id:writingExit");
  await a.waitFor("确定要离开书房？");
  expect(a.shows("id:sessionWords >> text:1")).toBe(true);
  expect(a.layout("退出书籍")!.clipped).toBe(false);
  await a.keyboard.press("escape");
  await a.waitFor("id:draft");
  expect(a.shows("退出书籍")).toBe(false);
  expect(a.value("id:draft")).toBe("归");
  await a.press("书架");
  await a.waitFor("继续写作");
  expect(a.requests().length).toBe(0);
});

test("书房快捷入口支持键盘焦点，移出焦点后主工具栏不移动", async () => {
  const a = await desk();
  const opacity = () => a.viewStyle("id:writingShortcuts")?.effectiveOpacity;
  const before = a.layout("role:button[全屏]")!;
  await a.hover("id:draft");
  expect(opacity()).toBe(0);
  await a.type("id:chapterTitle", " 山谷");
  for (let i = 0; i < 12 && opacity() !== 1; i++)
    await a.keyboard.press("shift+tab");
  expect(opacity()).toBe(1);
  await a.keyboard.press("enter");
  await a.waitFor("id:workNotes");
  await a.hover("id:draft");
  expect(opacity()).toBe(1);
  await a.press("role:button[设定]");
  await a.type("id:draft", "春山。");
  await a.hover("id:draft");
  expect(opacity()).toBe(0);
  expect(a.layout("role:button[全屏]")!.x).toBe(before.x);
});

test("补全覆盖保留到退出写作，不改全局默认，禁用项不可激活", async () => {
  const data = initial(),
    b = data.books[0];
  b.chapters.push({ ...chapter(2), body: "下章私有内容" });
  const profiles = [
    {
      code: "alpha",
      name: "默认通用",
      enabled: true,
      parameters: {},
      wait: 120,
    },
    {
      code: "inactive",
      name: "已停用",
      enabled: false,
      parameters: {},
      wait: 120,
    },
    {
      code: "fiction",
      name: "补全专用",
      enabled: true,
      parameters: { temperature: 0.3 },
      wait: 120,
    },
  ];
  const a = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    storage: {
      "library.v1": JSON.stringify(data),
      "model.local.profiles.v1": JSON.stringify(profiles),
      "model.local.remembered": "alpha",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body:
          JSON.stringify({
            response: "石板路上有脚印。",
            done: true,
            done_reason: "stop",
            eval_count: 4,
          }) + "\n",
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("AI 助手已开");
  await a.waitFor("跟随默认 · alpha");
  await a.press("选择模型");
  expect(a.enabled("补全模型 · inactive")).toBe(false);
  expect(a.layout("补全模型 · fiction")?.clipped).toBe(false);
  await a.press("补全模型 · fiction");
  await a.waitFor("fiction");
  await a.keyboard.press("escape");
  await a.press("AI 助手已开");
  await a.waitFor("fiction");
  await a.keyboard.press("escape");
  expect(a.requests().length).toBe(0);
  const body = "江面上还留着三只木筏，桥下已经看不见船夫。";
  await a.type("id:draft", body);
  await a.waitFor("id:inlineGhost", { timeout: 4200 });
  expect(a.requests().length).toBe(1);
  const sent = JSON.parse(a.requests()[0].body!);
  expect(sent.model).toBe("fiction");
  expect(sent.options.temperature).toBe(0.8);
  expect(sent.prompt.includes("下章私有内容")).toBe(false);
  expect(sent.prompt.includes("【前文】\n" + body)).toBe(true);
  expect(a.value("id:draft")).toBe(body);
  await a.keyboard.press("escape");
  await a.press("id:chapter-1");
  await a.press("id:completionStatus");
  await a.waitFor("fiction");
  await a.keyboard.press("escape");
  await a.press("退出");
  await a.press("退出书籍");
  await a.waitFor("id:worksScroll");
  await a.press("首页");
  await a.waitFor("继续写作");
  await a.press("继续写作");
  await a.press("id:completionStatus");
  await a.waitFor("跟随默认 · alpha");
  await a.keyboard.press("escape");
  await a.press("工具");
  expect(a.value("id:localModel")).toBe("alpha");
  expect(a.storage()["model.local.remembered"]).toBe("alpha");
  await a.clear("id:localModel");
  await a.type("id:localModel", "inactive");
  expect(a.value("id:localModel")).toBe("inactive");
  await a.press("仅本章开启行内续写");
  await a.waitFor("模型已禁用或配置不可用");
  expect(a.shows("关闭行内续写")).toBe(false);
  await a.clear("id:localModel");
  await a.type("id:localModel", "fiction");
  expect(a.shows("模型已禁用或配置不可用")).toBe(false);
  expect(a.requests().length).toBe(1);
});

test("写作台无模型时仍可切换补全开关，切章和重启沿用本机设置", async () => {
  const a = await desk(true);
  await a.press("AI 助手已开");
  await a.waitFor("AI 补全设置");
  await a.wait(120);
  expect(a.layout("id:writingPopover")!.width).toBe(280);
  expect(a.layout("id:writingPopover")!.clipped).toBe(false);
  expect(
    Math.abs(
      a.layout("id:writingPopover")!.x - a.layout("id:completionStatus")!.x,
    ) <= 1,
  ).toBe(true);
  expect(a.accessibility("id:completionToggle")?.selected).toBe(true);
  await a.press("自动补全");
  await a.waitFor("AI 助手已关");
  expect(a.accessibility("id:completionToggle")?.selected).toBe(false);
  await a.keyboard.press("escape");
  expect(a.shows("id:writingPopover")).toBe(false);
  await a.press("id:chapter-1");
  await a.waitFor("AI 助手已关");
  await a.wait(300);
  const storage = a.storage();
  expect(JSON.parse(storage.ew_ai_copilot_config).enabled).toBe(false);
  const cold = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    network: {},
    storage,
  });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  await cold.press("AI 助手已关");
  await cold.press("自动补全");
  await cold.waitFor("AI 助手已开");
  await cold.press("选择模型");
  await cold.press("跟随默认");
  await cold.keyboard.press("escape");
  await cold.type("id:draft", "远处的船已经靠岸，风里还有松木香。");
  await cold.wait(1950);
  expect(cold.requests().length).toBe(0);
  expect(a.requests().length).toBe(0);
});
test("状态栏统计敏感词次数并跟随章节，较窄的编辑区仍可到达取名、取词、画师", async () => {
  const a = await desk(true);
  await a.press("敏感词");
  await a.type("id:writingTerms", "云雀 雀羽");
  await a.press("完成");
  await a.type("id:draft", "云雀、云雀。雀羽。");
  await a.waitFor("敏感词: 3 处");
  await a.press("id:chapter-1");
  await a.waitFor("敏感词: 正常");
  await a.press("id:chapter-0");
  await a.waitFor("敏感词: 3 处");
  for (const width of [1100, 850, 1330]) {
    await a.setViewport(width, 720);
    for (const name of ["取名", "取词", "画师", "历史", "工具", "本地保存"]) {
      expect(a.layout("role:button[" + name + "]")?.clipped).toBe(false);
    }
    expect(a.layout("id:completionStatus")!.clipped).toBe(false);
  }
  await a.press("取词");
  await a.waitFor("id:wordPickerSearch");
  await a.keyboard.press("escape");
  await a.press("id:rail-词库");
  await a.waitFor("id:wordLibrarySearch");
  expect(a.shows("收起参考")).toBe(false);
  expect(a.value("id:draft")).toBe("云雀、云雀。雀羽。");
  expect(a.requests().length).toBe(0);
});
