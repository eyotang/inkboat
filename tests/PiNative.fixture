import { test, open, expect } from "nsh/test";
import { initial } from "./src/core/library";
const route = "POST http://127.0.0.1:11434/api/chat";
function response(content: string, name?: string, args?: object) {
  const message = {
    role: "assistant",
    content,
    tool_calls: name ? [{ function: { name, arguments: args } }] : undefined,
  };
  return {
    body:
      JSON.stringify({
        message,
        done: true,
        done_reason: "stop",
        prompt_eval_count: 7,
        eval_count: 4,
      }) + "\n",
  };
}
test("Pi 原生扩展逐次核对目录与章节，完成后才写入本书", async () => {
  const lib = initial();
  lib.books[0].name = "合成书";
  lib.books[0].chapters[0].body = "雾中响起汽笛";
  const raw = JSON.stringify(lib);
  const replies = [
    response("", "list_chapters", {}),
    response("", "read_chapter", { chapterId: "1" }),
    response("在港口。"),
  ];
  const a = await open("./App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      [route]: () => replies.shift()!,
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "故事发生在哪里？");
  await a.press("Pi 写作");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 章节目录");
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 读取章节");
  expect(a.requests().length).toBe(2);
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests().length).toBe(3);
  expect(a.requests()[2].body!.includes("雾中响起汽笛")).toBe(true);
});

async function work(
  replies: ReturnType<typeof response>[],
  question: string,
  width = 1216,
) {
  const raw = JSON.stringify(initial());
  const a = await open("./App.tsx", {
    width,
    height: 780,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", question);
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  return a;
}
test("Pi 窄窗展开侧栏保留待核对结果，取消重开不复用旧授权", async () => {
  const a = await work(
    [response("", "read_book", {}), response("已重新开始")],
    "有哪些书籍信息",
    756,
  );
  await a.waitFor("确认回传本次结果");
  await a.press("展开侧栏");
  await a.press("收起导航");
  await a.waitFor("确认回传本次结果");
  await a.press("取消工具对话");
  expect(a.requests().length).toBe(1);
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("回答已加入本书对话");
  await a.waitFor("已重新开始");
  expect(a.requests().length).toBe(2);
  expect(JSON.parse(a.requests()[1].body!).messages.length).toBe(2);
});
test("Pi 记忆的本机确认和回传确认独立", async () => {
  const a = await work(
    [
      response("", "remember_memory", { scope: "book", content: "船名是斑鸠" }),
      response("记录完毕"),
    ],
    "记住船名是斑鸠",
  );
  await a.waitFor("记住这条内容？");
  await a.press("记住");
  await a.waitFor("确认回传本次结果");
  expect(a.requests().length).toBe(1);
  await a.wait(440);
  expect(
    JSON.parse(a.storage()["library.v1"]!).books[0].memories[0].content,
  ).toBe("船名是斑鸠");
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  await a.waitFor("记录完毕");
  expect(a.requests().length).toBe(2);
});
test("Pi 写作先准备资料，单独生成新章，采用前保留原文", async () => {
  const a = await work(
    [
      response("", "prepare_writing", { target: "new_chapter" }),
      response("", "write_prose", {
        volumeId: "1",
        title: "海风",
        plan: "章末停在码头。",
      }),
      response("灯塔亮了。"),
    ],
    "写一章海边故事",
  );
  await a.waitFor("本书工具 · 准备写作");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成新章候选");
  await a.press("确认生成新章候选");
  await a.waitFor("新章候选已保存，尚未写入正式章节");
  await a.wait(420);
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].chapters[0].body).toBe(
    "",
  );
  expect(a.requests().length).toBe(3);
  const body = JSON.parse(a.requests()[2].body!);
  expect(body.tools === undefined).toBe(true);
  expect(body.messages.length).toBe(2);
  await a.press("采用新章候选");
  await a.press("确认采用新章");
  await a.waitFor("已采用新章");
  await a.wait(420);
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].chapters[0].body).toBe(
    "灯塔亮了。",
  );
});

test("Pi 原生连写在作者确认后发一章，采用前不写入，采用后同会话收尾一次", async () => {
  const goal = "在潮涨前点亮引航灯";
  const draft = "她点亮了引航灯。海潮刚刚漫过石阶。";
  const summary = "引航灯已经点亮，接下来可核对潮汐时间。";
  const directory = () => response("", "read_book", { view: "chapters" });
  const replies = [
    directory(),
    response("", "run_batch", { scope: "引航篇", steps: [{ goal }] }),
    directory(),
    response("", "prepare_writing", { target: "new_chapter", volumeId: "1" }),
    response("", "write_prose", {
      volumeId: "1",
      title: "引航",
      plan: { summary: goal },
    }),
    response(draft),
    response(summary),
  ];
  const a = await work(replies, "先制定引航篇的单章连写计划");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("按此计划批量写作");
  await a.press("按此计划批量写作");
  await a.waitFor("写作范围 · 引航篇");
  expect(a.requests().length).toBe(2);
  await a.press("确认批量写作");
  await a.waitFor("查看待采用候选");
  await a.wait(480);
  const pending = JSON.parse(a.storage()["library.v1"]!).books[0];
  expect(pending.chapters[0].body).toBe("");
  expect(pending.agentBatches[0].waitingReason).toBe("review");
  expect(pending.runs[0].output).toBe(draft);
  expect(a.requests().length).toBe(6);
  expect(a.requests()[2].body!.includes("批量写作 第 1/1 章")).toBe(true);
  const prose = JSON.parse(a.requests()[5].body!);
  expect(prose.tools === undefined).toBe(true);
  expect(prose.messages.length).toBe(2);
  await a.press("查看待采用候选");
  await a.press("采用新章候选");
  await a.press("确认采用新章");
  await a.waitFor(summary);
  await a.wait(500);
  const saved = JSON.parse(a.storage()["library.v1"]!).books[0];
  expect(saved.chapters.length).toBe(1);
  expect(saved.chapters[0].body).toBe(draft);
  expect(saved.agentBatches[0].status).toBe("completed");
  expect(!!saved.agentBatches[0].continuedAt).toBe(true);
  expect(saved.runs.length).toBe(3);
  for (const run of saved.runs) {
    expect(run.agentMode).toBe("pi");
    expect(run.pi.session).toBe(pending.runs[1].pi.session);
  }
  expect(saved.runs[0].pi.parent).toBe(saved.runs[1].pi.id);
  expect(saved.runs[1].pi.parent).toBe(saved.runs[2].pi.id);
  expect(a.requests().length).toBe(7);
  expect(a.requests()[6].body!.includes("已采用 1 章")).toBe(true);
  expect(replies.length).toBe(0);
});

test("Pi 会话重开后从旧回复分叉，回收恢复不丢另一条支线，冲突文件不覆盖", async () => {
  const a = await work([response("小舟正要出海")], "故事开端");
  await a.waitFor("回答已加入本书对话");
  await a.wait(500);
  const before = a.storage();
  const id = JSON.parse(before["library.v1"]!).books[0].runs[0].pi.session;
  const file = "pi.session." + id;
  expect(before[file]!.includes("小舟正要出海")).toBe(true);
  const replies = [response("向北航行"), response("向南航行")];
  const next = async (storage: Record<string, string>) => {
    const b = await open("./App.tsx", {
      width: 1216,
      height: 780,
      platform: "macos",
      storage,
      network: { [route]: () => replies.shift()! },
    });
    await b.waitFor("已保存");
    await b.press("Agent 写作");
    await b.type("id:agentModel", "fixture");
    return b;
  };
  const b = await next(before);
  await b.type("id:studioQuestion", "往北呢");
  await b.press("Pi 写作");
  await b.press("确认请求工具对话");
  await b.waitFor("回答已加入本书对话");
  await b.wait(480);
  const sent = JSON.parse(b.requests()[0].body!).messages;
  expect(sent[1].content).toBe("故事开端");
  expect(sent[2].content).toBe("小舟正要出海");
  expect(sent.length).toBe(4);
  await b.press("会话记录");
  await b.press("1 · 故事开端");
  await b.waitFor("回到最新回复");
  await b.type("id:studioQuestion", "改走南方");
  await b.press("Pi 写作");
  await b.press("确认请求工具对话");
  await b.waitFor("2 轮 · 2 个分支");
  await b.wait(480);
  expect(b.requests()[1].body!.includes("小舟正要出海")).toBe(true);
  expect(b.requests()[1].body!.includes("向北航行")).toBe(false);
  expect(b.storage()[file]!.includes("向南航行")).toBe(true);
  expect(b.storage()[file]!.includes("向北航行")).toBe(true);
  await b.press("搜索与管理对话");
  await b.press("回收对话 · 改走南方");
  await b.press("对话回收站");
  await b.press("恢复对话 · 改走南方");
  await b.press("会话记录");
  await b.press("2 · 往北呢");
  await b.waitFor("向北航行");
  await b.wait(480);
  const c = await next({ ...b.storage(), [file]: before[file] + "损坏内容" });
  await c.type("id:studioQuestion", "继续");
  await c.press("Pi 写作");
  await c.press("确认请求工具对话");
  await c.waitFor("保留原文件，按书库另存会话");
  expect(c.requests().length).toBe(0);
  await c.press("保留原文件，按书库另存会话");
  await c.wait(520);
  const after = c.storage(),
    newID = JSON.parse(after["library.v1"]!).books[0].runs[0].pi.session;
  expect(after[file]).toBe(before[file] + "损坏内容");
  expect(newID !== id).toBe(true);
  expect(after["pi.session." + newID]!.includes("向北航行")).toBe(true);
});

test("两条 Pi 会话分别确认工具，交替切换不会混用模型上下文或回传授权", async () => {
  const a = await work(
    [
      response("", "read_book", {}),
      response("", "list_chapters", {}),
      response("甲的答复"),
      response("乙的答复"),
    ],
    "甲的问题",
  );
  await a.waitFor("本书工具 · 作品信息");
  await a.press("新对话");
  await a.waitFor("切回对话 · 甲的问题");
  await a.type("id:studioQuestion", "乙的问题");
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("切回对话 · 甲的问题");
  await a.waitFor("本书工具 · 作品信息");
  expect(a.shows("本书工具 · 章节目录")).toBe(false);
  expect(a.requests().length).toBe(2);
  await a.press("确认回传本次结果");
  await a.waitFor("甲的答复");
  await a.press("切回对话 · 乙的问题");
  await a.waitFor("本书工具 · 章节目录");
  expect(a.shows("甲的答复")).toBe(false);
  expect(a.requests().length).toBe(3);
  await a.press("确认回传本次结果");
  await a.waitFor("乙的答复");
  await a.wait(500);
  expect(a.requests().length).toBe(4);
  expect(a.requests()[2].body!.includes("乙的问题")).toBe(false);
  expect(a.requests()[3].body!.includes("甲的问题")).toBe(false);
  const [second, first] = JSON.parse(a.storage()["library.v1"]!).books[0].runs;
  expect(first.pi.session === second.pi.session).toBe(false);
  expect(first.turn.thread === second.turn.thread).toBe(false);
  expect(first.turn.question).toBe("甲的问题");
  expect(first.pi.tools.join()).toBe("read_book");
  expect(second.turn.question).toBe("乙的问题");
  expect(second.pi.tools.join()).toBe("list_chapters");
});

test("后台 Pi 回复等待切回后保存，期间不替换新对话的输入", async () => {
  const late = { ...response("甲的延迟答复"), delay: 850 };
  const a = await work([late], "甲延迟问题");
  await a.press("新对话");
  await a.type("id:studioQuestion", "新对话待写");
  await a.waitFor("已返回");
  expect(a.requests().length).toBe(1);
  expect(a.shows("甲的延迟答复")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].runs.length).toBe(0);
  await a.press("切回对话 · 甲延迟问题");
  await a.waitFor("甲的延迟答复");
  await a.wait(480);
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].runs.length).toBe(1);
});

import { saveMaterial, emptyResource } from "./src/core/piResources";
test("Pi 检索并分段读取作者资源，逐项确认，书库仅保留使用摘要", async () => {
  const raw = JSON.stringify(initial());
  const draft = emptyResource();
  const row = saveMaterial(
    {
      ...draft,
      title: "灯塔开场",
      problem: "保留悬念",
      content: "测试引用第一段\n测试引用第二段",
      source: { ...draft.source, title: "自写", rightsNote: "练习" },
    },
    undefined,
    undefined,
    "fixture-r1",
  );
  const replies = [
    response("", "search_writing_resources", { query: "灯塔" }),
    response("", "read_writing_resource", {
      id: "fixture-r1",
      version: 1,
      reason: "参考开场",
      paragraphCount: 1,
    }),
    response("可以从汽笛写起。"),
  ];
  const a = await open("./App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "pi.resources.v1": JSON.stringify([row]),
    },
    network: { [route]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "分析开场");
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 查找写作资源");
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 读取写作资源");
  expect(a.requests()[1].body!.includes("测试引用")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("可以从汽笛写起。");
  expect(a.requests()[2].body!.includes("测试引用第一段")).toBe(true);
  expect(a.requests()[2].body!.includes("测试引用第二段")).toBe(false);
  await a.wait(460);
  const saved = a.storage()["library.v1"]!;
  expect(saved.includes("测试引用")).toBe(false);
  const run = JSON.parse(saved).books[0].runs[0];
  expect(run.resourceUsage.length).toBe(2);
  expect(
    a.storage()["pi.session." + run.pi.session]!.includes("测试引用"),
  ).toBe(false);
  await a.press("写作资源");
  await a.press("当前对话的资源使用记录（2）");
  await a.waitFor("读取 · 灯塔开场 · 第 1 版");
  await a.press("新对话");
  await a.press("写作资源");
  expect(a.shows("当前对话的资源使用记录（2）")).toBe(false);
});
test("Pi 开书提交带目标读者的新作品候选，手动采用后才会切到新书", async () => {
  const a = await work(
    [
      response("", "save_creation_draft", {
        entity: "book",
        fields: {
          title: "灯塔来信",
          intro: "信号来自百年之前",
          audience: "男频",
          category: "悬疑",
        },
      }),
    ],
    "开一部新书",
  );
  await a.waitFor("新书候选");
  await a.wait(470);
  const before = JSON.parse(a.storage()["library.v1"]!);
  expect(before.books.length).toBe(1);
  const run = before.books[0].runs[0];
  expect(run.pi.tools.join()).toBe("save_creation_draft");
  const id = "pi.session." + run.pi.session;
  expect(a.storage()[id]!.includes("信号来自百年之前")).toBe(false);
  await a.press("采用新书候选");
  await a.press("确认创建并切换");
  await a.waitFor("已创建《灯塔来信》，现在可以为新书写作");
  await a.wait(510);
  const saved = JSON.parse(a.storage()["library.v1"]!);
  expect(saved.books.length).toBe(2);
  expect(saved.index).toBe(1);
  expect(saved.books[1].chapters[0].title).toBe("第1章");
  expect(a.requests().length).toBe(1);
});

test("Pi 原版工具分组保留检索和读取参数，资料候选不进入下一轮对话", async () => {
  const a = await work(
    [
      response("", "read_writing_resource", {
        action: "search",
        query: "潮水",
      }),
      response("", "read_book", { view: "references", entity: "character" }),
      response("", "save_draft", {
        kind: "entity",
        entity: "character",
        fields: { name: "青栀", background: "尚未公开的候选身世" },
      }),
    ],
    "查找写作资源和人物，再提交一位新人物",
  );
  await a.waitFor("本书工具 · 查找写作资源");
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 读取资料");
  const req = JSON.parse(a.requests()[1].body!);
  const fn = req.messages.find(
    (m: { tool_calls?: unknown[] }) => m.tool_calls?.length,
  ).tool_calls[0].function;
  expect(fn.name).toBe("read_writing_resource");
  expect(fn.arguments.action).toBe("search");
  await a.press("确认回传本次结果");
  await a.waitFor("采用资料候选");
  await a.wait(500);
  const book = JSON.parse(a.storage()["library.v1"]!).books[0],
    run = book.runs[0];
  expect(run.turn.material.title).toBe("青栀");
  expect(book.cards.length).toBe(0);
  expect(
    a.storage()["pi.session." + run.pi.session]!.includes("尚未公开的候选身世"),
  ).toBe(false);
  await a.press("采用资料候选");
  await a.press("确认保存资料");
  await a.waitFor("已采用人物 · 青栀");
});
test("Pi 查目录再写章纲，写入前可核对并保留空白正文", async () => {
  const a = await work(
    [
      response("", "read_book", { view: "chapters" }),
      response("", "plan_chapters", {
        volumeId: "1",
        chapters: [
          {
            title: "雨巷",
            summary: "夜班结束，雨巷中亮起了旧招牌。",
            beats: ["出门", "抬头"],
          },
          { title: "抵达", summary: "找到旧址。" },
        ],
      }),
    ],
    "给第一卷写两章章纲",
  );
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("写入目录");
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].chapters.length).toBe(
    1,
  );
  await a.press("写入目录");
  await a.waitFor("已把 2 章章纲写进目录，作者可在目录里改。");
  await a.wait(500);
  const b = JSON.parse(a.storage()["library.v1"]!).books[0];
  expect(b.chapters.length).toBe(2);
  expect(b.chapters[0].prosePlan.planMeta.beats[1]).toBe("抬头");
  expect(b.chapters[1].body).toBe("");
  expect(b.runs[0].pi.tools.join()).toBe("read_book,plan_chapters");
});

async function scriptSession(source: string) {
  const library = initial();
  library.books[0].skills.push({
    name: "数词",
    enabled: true,
    summary: "按字计数",
    body: "按作者的要求调用脚本",
    files: [{ path: "scripts/count.js", content: source }],
  });
  const raw = JSON.stringify(library);
  const replies = [
    response("", "run_skill_script", {
      skill: "数词",
      script: "count.js",
      args: ["海和山"],
      reason: "计算字数",
    }),
    response("共三个字。"),
  ];
  const a = await open("./App.tsx", {
    width: 1056,
    height: 780,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "/数词 请计算三个字");
  await a.press("使用 /数词");
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("仅运行这一次");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes(source)).toBe(false);
  return a;
}

test("脚本先核对代码，独立计算后只发送作者核对的输出", async () => {
  const source = "console.log('字符统计', Array.from(process.argv[2]).length)";
  const a = await scriptSession(source);
  await a.press("查看代码");
  await a.waitFor(source);
  await a.press("仅运行这一次");
  await a.waitFor("脚本结果仅在本机展示，确认后才回传");
  expect(a.requests().length).toBe(1);
  expect(a.texts().join("").includes("字符统计 3")).toBe(true);
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("字符统计 3")).toBe(true);
  expect(a.requests()[1].body!.includes(source)).toBe(false);
  await a.wait(480);
  const run = JSON.parse(a.storage()["library.v1"]!).books[0].runs[0];
  expect(run.pi.tools.join()).toBe("run_skill_script");
  expect(
    a.storage()["pi.session." + run.pi.session]!.includes("字符统计 3"),
  ).toBe(false);
});

test("脚本可拒绝，在途计算可中止，不发送结果", async () => {
  const a = await scriptSession("console.log('不会执行')");
  await a.press("拒绝并停止");
  expect(a.shows("仅运行这一次")).toBe(false);
  expect(a.requests().length).toBe(1);
  const b = await scriptSession("for (;;) {}");
  await b.press("仅运行这一次");
  await b.waitFor("停止脚本");
  await b.press("停止脚本");
  await b.wait(350);
  expect(b.requests().length).toBe(1);
  expect(b.shows("确认回传本次结果")).toBe(false);
  expect(JSON.parse(b.storage()["library.v1"]!).books[0].runs.length).toBe(0);
});
test("Pi 重复选段等待作者重选，独立改稿请求只发送已核对的简报", async () => {
  const data = initial();
  const prefix = "开头不送出" + "雾".repeat(210);
  const body = prefix + "第一班船。钟响了。第二班船。钟响了。";
  data.books[0].chapters[0].body = body;
  const raw = JSON.stringify(data);
  const replies = [
    response("", "read_chapter", { chapterId: "1", purpose: "revision" }),
    response("", "write_prose", { chapterId: "1", selection: "钟响了。" }),
    response("船开了。"),
  ];
  const a = await open("./App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "改写钟声");
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("id:passageChoice");
  await a.press("id:passage-1");
  await a.press("确认位置");
  await a.press("重新选择位置");
  await a.press("id:passage-2");
  await a.press("确认位置");
  await a.waitFor("id:passagePreview");
  expect(a.requests().length).toBe(2);
  await a.press("确认生成选段改稿");
  await a.waitFor("已保存改稿候选，原文未改动");
  const request = JSON.parse(a.requests()[2].body!);
  expect(request.messages.length).toBe(2);
  expect(request.tools === undefined).toBe(true);
  expect(JSON.stringify(request).includes("开头不送出")).toBe(false);
  expect(JSON.parse(request.messages[1].content).选段改写.occurrence).toBe(2);
  await a.press("对照原文");
  await a.press("确认采用候选正文");
  await a.wait(470);
  const c = JSON.parse(a.storage()["library.v1"]!).books[0].chapters[0];
  expect(c.body).toBe(prefix + "第一班船。钟响了。第二班船。船开了。");
  expect(c.history[0]).toBe(body);
});

import { studyHash } from "./src/exchange/breakdown";
test("拆书结果进入 Pi，对话切换恢复引用，单独确认章节卡，不自动发送正文", async () => {
  const d = initial();
  delete d.starterId;
  const b = d.books[0],
    c = b.chapters[0];
  b.studySource = true;
  b.name = "回舟";
  c.title = "起风";
  c.body = "此段原文不得夹带";
  c.agentPace = {
    key: studyHash(JSON.stringify({ 章题: c.title, 正文: c.body })),
    oneLine: "船夫逆风出航",
    payoffCount: 0,
    payoffPeak: 0,
    info: 0,
    payoffTypes: [],
  };
  const raw = JSON.stringify(d);
  const replies = [
    response("", "read_breakdown", { projectId: "1", chapterNo: 1 }),
    response("人物的选择揭示了危机。"),
  ];
  const a = await open("./App.tsx", {
    width: 1320,
    height: 880,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("查看拆书结果");
  await a.press("去对话生成拆书报告");
  await a.waitFor("参考书 · 回舟 #1 ×");
  await a.type("id:agentModel", "fixture");
  await a.press("Pi 写作");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取拆书资料");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("船夫逆风出航")).toBe(false);
  expect(a.requests()[0].body!.includes("本轮参考")).toBe(true);
  await a.press("新对话");
  expect(a.shows("参考书 · 回舟 #1 ×")).toBe(false);
  const back = a.texts().find((t) => t.startsWith("@回舟"));
  expect(!!back).toBe(true);
  await a.press("切回对话 · "+back!.slice(0,28));
  await a.waitFor("参考书 · 回舟 #1 ×");
  await a.press("确认回传本次结果");
  await a.waitFor("人物的选择揭示了危机。");
  await a.wait(480);
  expect(a.requests()[1].body!.includes("船夫逆风出航")).toBe(true);
  expect(a.requests().some((r) => r.body!.includes("此段原文不得夹带"))).toBe(
    false,
  );
  const saved = a.storage(),
    run = JSON.parse(saved["library.v1"]!).books[0].runs[0];
  expect(run.turn.references[0].kind).toBe("breakdown");
  const history = saved["pi.session." + run.pi.session]!;
  expect(history.includes("回舟")).toBe(true);
  expect(history.includes("船夫逆风出航")).toBe(false);
});
