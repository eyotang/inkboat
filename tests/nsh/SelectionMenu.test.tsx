import { open, test, expect } from "nsh/test";
import { initial, chapter, decode } from "../../src/core/library";

const original = "渡口的信。\n渡口的信。\n暮色已深。";
async function desk(body = original, model = "fixture", voice = false) {
  const data = initial(),
    b = data.books[0];
  b.name = "雾港来信";
  b.chapters[0].body = body;
  b.chapters[0].prosePlan = {
    summary: "赶在天亮前离开",
    detail: "不提交细纲",
    expanded: false,
  };
  b.chapters.push({ ...chapter(2), body: "其他章节的机密" });
  if (voice)
    b.cards.push(
      {
        kind: "角色",
        title: "林舟",
        content: "不提交的设定",
        character: { voice: "轻声慢语" },
        removed: false,
      },
      { kind: "角色", title: "陈生", content: "没有填写指纹", removed: false },
      { kind: "角色", title: "废稿", content: "", removed: true },
    );
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    clock: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      ...(model ? { "model.local.remembered": model } : {}),
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"response":"海面","done":false}\n',
        parts: [
          {
            delay: 750,
            body: '{"response":"无风。","done":true,"eval_count":5}\n',
          },
        ],
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  const press = async (label: string) => a.press("id:bubble-" + label);
  const select = async () => {
    await a.type("id:draft", "");
    if (body.includes("\n")) {
      await a.keyboard.press("mod+up");
      await a.keyboard.press("down");
      await a.keyboard.press("mod+shift+right");
    } else await a.keyboard.press("mod+a");
    await a.waitFor("id:selectionMenu");
  };
  const saved = async () => {
    await a.wait(900);
    return decode(a.storage()["library.v1"]).books[0];
  };
  await select();
  return { a, press, select, saved };
}
test("原地划词只改第二处相同文字，就地标注后采纳，可单步撤销重做且可重开", async () => {
  const { a, press, saved } = await desk();
  const draft = a.layout("id:draft")!;
  await press("AI润色");
  expect(a.layout("id:draft")).toEqual(draft);
  await press("润色");
  await a.waitFor("海面");
  expect(a.value("id:draft")).toBe(original);
  expect(a.shows("id:reviewAccept")).toBe(false);
  await a.waitFor("id:reviewAccept");
  expect(a.value("id:draft")).toBe("渡口的信。\n海面无风。\n暮色已深。");
  expect(a.shows("AI 已修改")).toBe(true);
  expect(a.shows("id:selectionMenu")).toBe(false);
  const payload = JSON.parse(a.requests()[0].body!);

  expect(payload.prompt.endsWith("【选中文本】\n渡口的信。")).toBe(true);
  expect(payload.prompt.includes("赶在天亮前离开")).toBe(true);
  expect(payload.prompt.includes("暮色已深。")).toBe(true);
  expect(
    payload.prompt.includes("其他章节的机密") ||
      payload.prompt.includes("不提交细纲"),
  ).toBe(false);
  await a.press("id:reviewAccept");
  const result = "渡口的信。\n海面无风。\n暮色已深。";
  expect(a.value("id:draft")).toBe(result);
  expect(a.shows("id:selectionMenu")).toBe(false);
  const b = await saved();
  expect(b.runs[0].applied).toBe(true);
  expect(b.runs[0].task).toBe("润色");
  expect(b.chapters[0].history.length > 0).toBe(true);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(original);
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe(result);
  expect((await saved()).chapters[0].body).toBe(result);
  const next = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: a.storage(),
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe(result);
});
test("停止半截流与放弃完整结果不改变原文、采纳历史或草稿", async () => {
  const { a, press, saved } = await desk("清晨的渔港。");
  await press("AI润色");
  await press("扩写");
  await a.waitFor("海面");
  await a.press("停止");
  await a.waitFor("已停止，本次结果未应用");
  await a.wait(1100);
  expect(a.shows("id:reviewAccept")).toBe(false);
  await press("纠错");
  await a.waitFor("id:reviewAccept");
  await a.press("id:reviewDiscard");
  expect(a.value("id:draft")).toBe("清晨的渔港。");
  const b = await saved();
  expect(b.runs.length).toBe(0);
  expect(b.chapters[0].history.length).toBe(0);
  expect(a.requests().length).toBe(2);
});
test("改写期间切章、返回后更改选区都丢弃迟到结果", async () => {
  const { a, press, select, saved } = await desk();
  await press("AI润色");
  await press("去AI味");
  await a.waitFor("海面");
  await a.press("id:chapter-1");
  await a.wait(1100);
  expect(a.value("id:draft")).toBe("其他章节的机密");
  expect(a.shows("id:reviewAccept")).toBe(false);
  await a.press("id:chapter-0");
  await select();
  await press("AI润色");
  await press("纠错");
  await a.waitFor("海面");
  await a.type("id:draft", "补记");
  await a.wait(1100);
  expect(a.shows("id:reviewAccept")).toBe(false);
  expect((await saved()).runs.length).toBe(0);
  expect(a.value("id:draft")!.includes("海面")).toBe(false);
});
test("人物口吻限本书角色，指令输入支持中文合成、回车提交", async () => {
  const { a, press, select } = await desk(original, "fixture", true);
  await press("AI润色");
  await press("按人物口吻");
  expect(a.shows("陈生（无指纹）")).toBe(true);
  expect(a.shows("id:bubble-person-2")).toBe(false);
  await a.press("id:bubble-person-0");
  await a.waitFor("id:reviewAccept");
  const body = a.requests()[0].body!;
  expect(body.includes("轻声慢语") && body.includes("林舟")).toBe(true);
  expect(body.includes("不提交的设定")).toBe(false);
  await a.press("id:reviewDiscard");
  await select();
  await press("AI润色");
  await a.compose("id:bubbleInstruction", "ke");
  await a.compose("id:bubbleInstruction", "");
  await a.type("id:bubbleInstruction", "语气更克制");
  await a.submit("id:bubbleInstruction");
  await a.waitFor("id:reviewAccept");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("语气更克制")).toBe(true);
  expect(a.requests()[1].body!.includes("轻声慢语")).toBe(false);
});
test("没有模型保留原文，云端需确认且拒绝后无网络请求", async () => {
  const missing = await desk(original, "");
  await missing.press("AI润色");
  await missing.press("润色");
  await missing.a.waitFor(
    "还没有可用模型，请先到「模型管理」添加并启用一个文本模型",
  );
  expect(missing.a.requests().length).toBe(0);
  const { a, press } = await desk(original, "[远程:deepseek] fixture");
  await press("AI润色");
  await press("去AI味");
  await a.waitFor("取消请求");
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  expect(a.value("id:draft")).toBe(original);
});
test("新建关联节点携带实际段落与次序，保存后仍指向原选区", async () => {
  const { a, press, saved } = await desk();
  await press("绑定");
  await press("新建关联节点");
  await a.waitFor("id:storyName");
  expect(a.value("id:storyName")).toBe("渡口的信。");
  await a.press("保存并更新导图");
  const graph = (await saved()).stories!;
  expect(graph.plotBindings.length).toBe(1);
  expect(graph.plotBindings[0].anchorStart).toBe(6);
  expect(graph.plotBindings[0].anchorText).toBe("渡口的信。");
  expect(a.requests().length).toBe(0);
});
test("问 Agent 新建对话只预填选中段落，未发出请求", async () => {
  const { a, press } = await desk();
  await press("更多");
  await press("问 Agent");
  await a.waitFor("id:studioQuestion");
  expect(a.value("id:studioQuestion")).toBe(
    "@第1章\n\n以下是我选中的正文片段：\n\n渡口的信。",
  );
  expect(a.requests().length).toBe(0);
});
test("复制和分层退出保留原稿，Escape 先收起子面板再清除选区", async () => {
  const { a, press } = await desk();
  await press("更多");
  await press("复制片段");
  await a.waitFor("已复制片段");
  expect(a.clipboard()).toBe("渡口的信。");
  await press("AI润色");
  await press("按人物口吻");
  await a.waitFor("这本书还没有人物资料，先到“人物”里建一个。");
  await a.keyboard.press("escape");
  expect(a.shows("id:bubbleInstruction")).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("id:bubbleInstruction")).toBe(false);
  expect(a.shows("id:selectionMenu")).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("id:selectionMenu")).toBe(false);
  expect(a.value("id:draft")).toBe(original);
  expect(a.requests().length).toBe(0);
});
test("侧栏压窄时浮层和自定义指令仍能操作，收起后不丢选区", async () => {
  const { a, press } = await desk();
  await a.setViewport(880, 582);
  await press("绑定");
  await press("绑定到时间线");
  await a.waitFor("id:writingPanelClose");
  expect(a.shows("id:selectionMenu")).toBe(false);
  await a.press("id:writingPanelClose");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+a");
  await press("AI润色");
  await a.type("id:bubbleInstruction", "删去重复的词");
  const layout = a.layout("id:selectionOverlay")!;
  expect(
    layout.x >= 0 &&
      layout.y >= 0 &&
      layout.x + layout.width <= 880 &&
      layout.y + layout.height <= 582,
  ).toBe(true);
  await a.press("提交划词指令");
  await a.waitFor("id:reviewAccept");
  await a.press("id:reviewDiscard");
  expect(a.value("id:draft")).toBe(original);
  expect(a.requests().length).toBe(1);
});
test("改写富文本后保留相邻段落样式及原文，撤销恢复原标记", async () => {
  const { a, press, saved } = await desk();
  await a.keyboard.press("mod+b");
  await a.waitFor("id:selectionMenu");
  await press("AI润色");
  await press("扩写");
  await a.waitFor("id:reviewAccept");
  await a.press("id:reviewAccept");
  const doc = (await saved()).chapters[0].rich!;
  expect(doc.content?.[1].content?.[0].text).toBe("海面无风。");
  expect(doc.content?.[1].content?.[0].marks?.[0].type).toBe("bold");
  expect(doc.content?.[0].content?.[0].marks?.length ?? 0).toBe(0);
  await a.press("id:draft-undo");
  const c = (await saved()).chapters[0];
  expect(c.body).toBe(original);
  expect(c.rich?.content?.[1].content?.[0].marks?.[0].type).toBe("bold");
});
test("滚动后浮层跟随选区，滚出视口隐藏，再滚回仍能操作", async () => {
  const body = Array.from(
    { length: 49 },
    (_, i) => "第" + (i + 1) + "段。",
  ).join("\n");
  const { a, press } = await desk(body);
  const first = a.layout("id:selectionOverlay")!;
  await a.scroll("id:draft", 500);
  const moved = a.layout("id:selectionOverlay");
  expect(first.height).toBe(38);
  expect(!moved || moved.hidden || moved.clipped || moved.height === 0).toBe(
    true,
  );
  await a.scroll("id:draft", -500);
  await press("更多");
  await press("复制片段");
  expect(a.clipboard()).toBe("第2段。");
});
test("从划词进入保持原宽度，选定时间节点后再划词绑定到正文", async () => {
  const { a, press, select, saved } = await desk();
  await press("绑定");
  await press("绑定到时间线");
  await a.waitFor("新建第一个节点");
  expect(a.layout("id:writingPanel")!.width).toBe(384);
  expect(a.shows("id:selectionMenu")).toBe(false);
  await a.press("新建第一个节点");
  await a.type("id:time-title", "抵达渡口");
  await a.type("id:time-timeLabel", "初三");
  await a.press("id:time-save");
  await a.waitFor("已保存时间节点");
  await a.press("id:time-event-0");
  await select();
  await press("绑定");
  await press("绑定到时间线");
  const b = await saved();
  const link = b.stories?.plotBindings[0];
  expect(link?.anchorText).toBe("渡口的信。");
  expect(link?.anchorStart).toBe(6);
  expect(link?.timelineEventId).toBe(b.cards[0].storyKey);
  await a.press("id:writingPanelClose");
  await a.press("id:rail-时间线");
  expect(a.layout("id:writingPanel")!.width).toBe(560);
});
