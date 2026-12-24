import { test, expect, open } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { namingSystem } from "../../src/core/naming";

const local = "POST http://127.0.0.1:11434/api/generate";
const compatible = "POST http://127.0.0.1:11434/v1/chat/completions";
const remote = "POST https://api.deepseek.com/chat/completions";
const completion = {
  body: {
    choices: [{ message: { content: "顾海 顾澜" }, finish_reason: "stop" }],
  },
};
const model = "model.local.remembered";
const list = "model.local.profiles.v1";
const profiles = JSON.stringify([
  {
    code: "inactive",
    name: "已停用",
    enabled: false,
    wait: 120,
    parameters: {},
  },
  {
    code: "[v1] selected",
    name: "兼容模型",
    enabled: true,
    wait: 120,
    parameters: { temperature: 1.1 },
  },
]);
function fixture() {
  const data = initial();
  const b = data.books[0];
  b.name = "不会外发的书名";
  b.notes = "不会外发的设定";
  b.chapters[0].body = "舟行。";
  b.chapters[0].bookmark = 1;
  return data;
}
async function launch(
  options: {
    storage?: Record<string, string>;
    data?: ReturnType<typeof fixture>;
    replies?: string[];
    delay?: number;
  } = {},
) {
  const responses = options.replies ?? ["苏岚 苏岚\n沈汐"];
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    clock: {},
    storage: {
      "library.v1": JSON.stringify(options.data ?? fixture()),
      [model]: "fixture",
      ...options.storage,
    },
    network: {
      [local]: () => ({
        delay: options.delay ?? 0,
        body: { done: true, response: responses.shift() ?? "" },
      }),
      [compatible]: completion,
      [remote]: completion,
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("回到本章标记");
  await a.press("取名");
  await a.waitFor("id:namingPanel");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
async function saved(a: App) {
  await a.wait(400);
  return decode(a.storage()["library.v1"]);
}
test("快速取名按原版居中和拖动，七类各自保留条件，组词未完禁止关闭", async () => {
  const a = await launch();
  const pos = () => a.layout("id:namingPanel")!;
  expect([pos().width, pos().height, pos().x, pos().y]).toEqual([
    800, 607, 356, 134,
  ]);
  expect(a.layout("id:namingGenerate")!.clipped).toBe(false);
  // Vue and the native host round half-pixel positions in opposite directions.
  for (const [selector, y, w, h] of [
    ["naming-style", 197, 279, 32],
    ["naming-era", 245, 135, 32],
    ["namingFixed", 463, 279, 36],
    ["nameBrief", 539, 279, 80],
    ["namingGenerate", 671, 279, 38],
  ] as const) {
    const node = a.layout("id:" + selector)!;
    expect([node.x, node.width, node.height]).toEqual([457, w, h]);
    expect(Math.abs(node.y - y) <= 1).toBe(true);
  }
  await a.drag("id:namingDrag", { x: 120, y: 40 });
  expect(pos().x).toBe(476);
  await a.press("单姓");
  expect(a.value("id:namingFixed")!.length).toBe(1);
  await a.press("复姓");
  expect(a.value("id:namingFixed")!.length).toBe(2);
  const surname = a.value("id:namingFixed");
  await a.compose("id:nameBrief", "han");
  expect(a.enabled("id:namingClose")).toBe(false);
  expect(a.enabled("id:namingGenerate")).toBe(false);
  await a.compose("id:nameBrief", "");
  await a.type("id:nameBrief", "寒门");
  await a.press("女");
  for (const [id, option] of [
    ["location", "秘境"],
    ["faction", "家族"],
    ["skill", "内功"],
    ["equipment", "法宝"],
    ["monster", "亡灵"],
    ["item", "奇物"],
  ]) {
    await a.press("id:naming-category-" + id);
    expect(a.value("id:namingFixed")).toBe("");
    expect(a.value("id:nameBrief")).toBe("");
    await a.press(option);
    await a.press("3字");
    await a.type("id:namingFixed", option);
    expect(a.accessibility("role:button[" + option + "]")?.selected).toBe(true);
  }
  await a.press("id:naming-category-person");
  expect(a.value("id:namingFixed")).toBe(surname);
  expect(a.accessibility("role:button[女]")?.selected).toBe(true);
  await a.press("id:namingClose");
  await a.press("取名");
  expect(pos().x).toBe(356);
  expect(a.value("id:nameBrief")).toBe("寒门");
  await a.press("id:naming-category-location");
  expect(a.value("id:namingFixed")).toBe("秘境");
  expect(a.accessibility("role:button[3字]")?.selected).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("id:namingPanel")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("仅发送取名场景条件，去重后可复制与连续插入光标，正文可撤销并记入 AI 字数", async () => {
  const a = await launch();
  await a.press("id:naming-style");
  await a.press("日本");
  await a.press("id:naming-era");
  await a.press("古代");
  await a.press("id:naming-reference");
  await a.press("诗词");
  await a.press("中性");
  await a.press("不限");
  await a.type("id:namingFixed", "苏");
  await a.type("id:nameBrief", "清冷");
  await a.press("id:namingGenerate");
  await a.waitFor("已生成 2 个人物名称");
  const payload = JSON.parse(a.requests()[0].body!);
  expect(payload.system).toBe(namingSystem.defaultText);
  expect(payload.options.temperature).toBe(0.9);
  expect(payload.prompt).toBe(
    "生成【人物】名字。\ncategory：人物\nstyle：日本 · 古代（参考诗词）\ngenderOrProp：中性\nwordCount：不限\nfixedSurname：苏\nrequirements：清冷",
  );
  expect(a.shows("id:naming-insert-2")).toBe(false);
  await a.press("id:naming-copy-0");
  expect(a.clipboard()).toBe("苏岚");
  expect(a.value("id:draft")).toBe("舟行。");
  await a.press("id:naming-insert-0");
  await a.press("id:naming-insert-1");
  expect(a.value("id:draft")).toBe("舟苏岚沈汐行。");
  const c = (await saved(a)).books[0].chapters[0];
  expect(Object.values(c.aiDays)).toEqual([4]);
  expect(Object.values(c.pasteDays)).toEqual([]);
  await a.press("id:namingClose");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("舟苏岚行。");
  await a.press("取名");
  expect(a.shows("id:naming-insert-1")).toBe(true);
});

test("切类别和关闭时结果仍回到发起类别，失败不清空候选，离开作品后释放", async () => {
  const a = await launch({ delay: 500, replies: ["回风港 清溪谷", ""] });
  await a.press("id:naming-category-location");
  await a.press("id:namingGenerate");
  expect(a.enabled("id:namingGenerate")).toBe(false);
  await a.press("id:naming-category-item");
  await a.press("id:namingClose");
  await a.wait(700);
  await a.press("取名");
  expect(a.shows("id:naming-insert-0")).toBe(false);
  await a.press("id:naming-category-location");
  await a.waitFor("回风港");
  await a.press("id:namingGenerate");
  await a.wait(700);
  expect(a.shows("AI 暂无返回内容")).toBe(true);
  expect(a.shows("回风港")).toBe(true);
  await a.press("书架");
  await a.press("继续写作");
  await a.press("取名");
  expect(a.accessibility("id:naming-category-person")?.selected).toBe(true);
  await a.press("id:naming-category-location");
  expect(a.shows("回风港")).toBe(false);
});

test("可改取名提示词与温度，遵守模型禁用并按本次选择调用兼容服务，不覆盖默认模型", async () => {
  const a = await launch({ storage: { [list]: profiles } });
  await a.press("id:namingSettings");
  await a.type("id:nameModel", "inactive");
  await a.press("保存设置");
  await a.waitFor("模型代码无效或已禁用");
  expect(a.requests().length).toBe(0);
  await a.press("id:namingModels");
  await a.press("selected");
  await a.clear("id:namingSystem");
  await a.type("id:namingSystem", "只输出名字");
  await a.clear("id:namingTemperature");
  await a.type("id:namingTemperature", "3");
  await a.press("保存设置");
  await a.waitFor("请输入 0 到 2 之间的温度");
  await a.clear("id:namingTemperature");
  await a.type("id:namingTemperature", "0");
  await a.press("保存设置");
  await a.press("id:namingGenerate");
  await a.waitFor("顾海");
  const body = JSON.parse(a.requests()[0].body!);
  expect(body.temperature).toBe(0);
  expect(body.messages[0]).toEqual({ role: "system", content: "只输出名字" });
  expect(body.messages[1].content.startsWith("生成【人物】名字。")).toBe(true);
  expect(body.model).toBe("selected");
  expect(a.storage()[model]).toBe("fixture");
  const prompt = (await saved(a)).promptEdits["naming.system"];
  expect(prompt.temperature).toBe(0);
  expect(prompt.text).toBe("只输出名字");
  await a.press("id:namingSettings");
  await a.press("恢复默认");
  await a.press("保存设置");
  expect((await saved(a)).promptEdits["naming.system"]).toBe(undefined);
});

test("云端取名发送前逐次授权，取消不外发，消息不含稿件、设定或书名", async () => {
  const a = await launch({ storage: { [model]: "[远程:deepseek] sample" } });
  await a.press("id:namingGenerate");
  await a.waitFor("取消请求");
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  await a.press("id:namingGenerate");
  await a.waitFor("取消请求");
  await a.type("id:remoteKey", "simulated-naming");
  await a.press("确认发送这一次");
  await a.waitFor("顾澜");
  const request = a.requests()[0].body!;
  expect(request.includes("不会外发")).toBe(false);
  expect(request.includes("舟行")).toBe(false);
  expect(JSON.parse(request).messages[0].content).toBe(
    namingSystem.defaultText,
  );
  expect(JSON.stringify(a.storage()).includes("simulated-naming")).toBe(false);
  await a.press("id:namingGenerate");
  await a.waitFor("取消请求");
  expect(a.requests().length).toBe(1);
  await a.press("取消请求");
});

test("未选模型时先配置，窄窗可切换条件和结果，取名条件变化不采纳迟到答复", async () => {
  const a = await launch({
    storage: { [model]: "" },
    delay: 700,
    replies: ["旧答复", "深海"],
  });
  await a.press("id:namingGenerate");
  expect(a.shows("还没有可用模型，请选择或输入模型代码")).toBe(true);
  expect(a.requests().length).toBe(0);
  await a.type("id:nameModel", "fixture");
  await a.press("保存设置");
  await a.setViewport(488, 610);
  expect(a.layout("id:namingPanel")!.width).toBe(464);
  await a.press("id:namingGenerate");
  await a.type("id:nameBrief", "海洋");
  await a.wait(900);
  expect(a.shows("取名条件或提示词已变化，请重新生成")).toBe(true);
  expect(a.shows("旧答复")).toBe(false);
  await a.press("id:namingGenerate");
  await a.waitFor("深海");
  expect(a.layout("id:naming-insert-0")!.clipped).toBe(false);
  await a.press("条件");
  expect(a.value("id:nameBrief")).toBe("海洋");
  await a.press("结果");
  expect(a.shows("深海")).toBe(true);
});

test("富文本选区插入候选替换原选区，撤销恢复内容和样式", async () => {
  const data = fixture(),
    c = data.books[0].chapters[0];
  c.rich = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: c.body, marks: [{ type: "bold" }] }],
      },
    ],
  };
  c.formatted = { body: c.body, doc: c.rich };
  const a = await launch({ data });
  await a.press("id:namingGenerate");
  await a.waitFor("沈汐");
  await a.drag("id:namingDrag", { x: -340, y: 0 });
  await a.press("回到本章标记");
  await a.keyboard.press("mod+a");
  await a.press("id:naming-insert-1");
  expect(a.value("id:draft")).toBe("沈汐");
  await a.press("id:namingClose");
  await a.press("id:draft-undo");
  const savedChapter = (await saved(a)).books[0].chapters[0];
  expect(savedChapter.body).toBe(c.body);
  expect(savedChapter.rich).toEqual(c.rich);
});

test("生成任务取得本章控制权时释放取名器，不允许晚到候选覆盖正文", async () => {
  const data = fixture(),
    b = data.books[0];
  b.workflowModel = "fixture";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "灯塔",
    targetWords: "60",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "旧港", chapterCount: 1 }],
  };
  b.chapters[0].workflowId = "c1";
  b.chapters[0].prosePlan = { summary: "港口", detail: "潮水", expanded: true };
  const a = await launch({ data, delay: 5000 });
  await a.press("id:namingGenerate");
  await a.waitUntil(() => a.requests().length === 1);
  await a.press("自动生文");
  await a.press("id:workflow-重写");
  await a.press("开始重写");
  await a.waitFor("id:workflowDraftLocked");
  expect(a.shows("id:namingPanel")).toBe(false);
  await a.press("普通编辑");
  expect(a.enabled("取名")).toBe(false);
  await a.press("自动生文");
  await a.press("停止重写");
  await a.press("普通编辑");
  await a.press("取名");
  await a.wait(5200);
  expect(a.shows("id:naming-insert-0")).toBe(false);
  expect(a.value("id:draft")).toBe("舟行。");
});
