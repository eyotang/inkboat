import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const base = { width: 1150, height: 820, platform: "macos" as const };
const route = "POST http://127.0.0.1:11434/api/chat";
function call(name: string, args: object) {
  return {
    done: true,
    eval_count: 4,
    message: {
      content: "",
      role: "assistant",
      tool_calls: [{ function: { name, arguments: args } }],
    },
  };
}
const ask = call("ask_author", {
  question: "第一章从哪里开始？",
  multiple: true,
  afterAnswer: "continue",
  options: [
    { title: "港口", description: "开场有汽笛声" },
    { title: "车站" },
    { title: "灯塔" },
  ],
});
const answer = {
  done: true,
  eval_count: 9,
  message: { role: "assistant", content: "海边开场。" },
};
async function start(replies: object[], width = 1150) {
  const lib = initial();
  lib.books[0].chapters[0].body = "原稿未动";
  const app = await open("../../App.tsx", {
    ...base,
    width,
    storage: { "library.v1": JSON.stringify(lib) },
    network: { [route]: () => ({ body: replies.shift() }) },
  });
  await app.waitFor("已保存");
  await app.press("Agent 写作");
  await app.type("id:agentModel", "fixture");
  await app.type("id:studioQuestion", "先帮我确认开场");
  await app.press("预览本书工具对话");
  await app.press("确认请求工具对话");
  return app;
}

test("作者多选与补充，逐次核对后回传，重开保留决定和会话上下文", async () => {
  const a = await start([ask, answer]);
  await a.waitFor("询问作者");
  expect(a.enabled("提交回答")).toBe(false);
  await a.press("港口");
  await a.press("车站");
  await a.press("灯塔");
  await a.press("车站");
  await a.type("id:agentAnswer", "要有雨声");
  await a.press("提交回答");
  await a.waitFor("请核对回答，确认后才回传");
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  await a.waitFor("海边开场。");
  const body = JSON.parse(a.requests()[1].body!);
  const result = JSON.parse(body.messages.at(-1).content);
  expect(result.selected.join(",")).toBe("港口,灯塔");
  expect(result.selectedIds.join(",")).toBe("o1,o3");
  expect(result.text).toBe("要有雨声");
  expect(a.requests()[1].body!.includes("原稿未动")).toBe(false);
  await a.wait(380);
  const book = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(book.runs[0].outputTokens).toBe(13);
  expect(book.runs[0].turn.decisions[0].includes("要有雨声")).toBe(true);
  expect(book.chapters[0].body).toBe("原稿未动");
  const b = await open("../../App.tsx", { ...base, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.type("id:studioQuestion", "按前面的主意继续");
  await b.press("预览对话输入");
  expect(
    b.texts().some((t) => t.includes("最近对话") && t.includes("要有雨声")),
  ).toBe(true);
  expect(b.requests().length).toBe(0);
});

test("窄窗文字提问可暂停，取消单选不提交", async () => {
  const a = await start(
    [
      call("ask_author", { question: "希望写几章？", afterAnswer: "pause" }),
      call("ask_author", {
        question: "选一种",
        afterAnswer: "continue",
        options: [{ title: "甲" }, { title: "乙" }],
      }),
    ],
    540,
  );
  await a.waitFor("希望写几章？");
  await a.type("id:agentAnswer", "七章");
  await a.press("保存回答并暂停");
  await a.waitFor("回答已存入本书对话，尚未回传");
  expect(a.requests().length).toBe(1);
  await a.type("id:studioQuestion", "用哪种视角");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("选一种");
  expect(a.requests()[1].body!.includes("七章")).toBe(true);
  await a.press("甲");
  await a.press("乙");
  expect(a.accessibility("role:button[甲]")?.selected).toBe(false);
  await a.press("取消本次选择");
  expect(a.value("id:studioQuestion")).toBe("用哪种视角");
  expect(a.shows("询问作者")).toBe(false);
  expect(a.requests().length).toBe(2);
  await a.wait(360);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(1);
});

test("标题和置顶随会话保存，新一轮继承，支持检索、回收和恢复", async () => {
  const a = await start([answer, answer, answer]);
  await a.waitFor("海边开场。");
  await a.press("搜索与管理对话");
  await a.press("重命名对话");
  await a.type("id:threadTitle", "渡口小会");
  await a.press("保存标题");
  await a.press("置顶对话");
  await a.waitFor("已置顶");
  await a.type("id:studioQuestion", "补充");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests()[1].body!.includes("渡口小会")).toBe(false);
  await a.press("新对话");
  await a.type("id:studioQuestion", "另一个开头");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("回答已加入本书对话");
  await a.wait(410);
  const book = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(book.runs[0].turn.title === undefined).toBe(true);
  expect(book.runs[1].turn.title).toBe("渡口小会");
  expect(book.runs[1].turn.pinned).toBe(true);
  const b = await open("../../App.tsx", { ...base, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  expect(
    b.layout("id:agentThread-1")!.y < b.layout("id:agentThread-2")!.y,
  ).toBe(true);
  await b.press("搜索与管理对话");
  await b.type("id:threadQuery", "渡口");
  expect(b.shows("打开对话 · 另一个开头")).toBe(false);
  await b.press("回收对话 · 渡口小会");
  await b.press("对话回收站");
  await b.press("恢复对话 · 渡口小会");
  await b.waitFor("取消置顶");
  await b.press("取消置顶");
  await b.waitFor("置顶对话");
  expect(b.requests().length).toBe(0);
});

test("原版内置技能支持斜杠选择，文字技能候选在重启后可编辑采用，仅选中时带入", async () => {
  const skill = call("save_draft", {
    kind: "skill",
    name: "段尾落点",
    description: "悬疑段落末尾用",
    instructions: "每段停在意外的声音。",
  });
  const a = await open("../../App.tsx", {
    ...base,
    network: { [route]: { body: skill } },
  });
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type(
    "id:studioQuestion",
    "/skill:create-skill 帮我把段尾写法存成技能",
  );
  await a.press("使用 /创建技能");
  expect(a.value("id:studioQuestion")).toBe("帮我把段尾写法存成技能");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("技能候选");
  await a.wait(380);
  expect(a.requests()[0].body!.includes("优先写文字指令")).toBe(true);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].skills.length).toBe(0);
  const b = await open("../../App.tsx", { ...base, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.waitFor("技能候选");
  expect(b.value("id:agentSkillBody")).toBe("每段停在意外的声音。");
  await b.type("id:agentSkillBody", "结尾例外。");
  await b.press("采用技能");
  await b.waitFor("已采用技能 · 段尾落点");
  await b.wait(380);
  const saved = JSON.parse(b.storage()["library.v1"]).books[0];
  expect(saved.skills.length).toBe(1);
  expect(saved.skills[0].body).toBe("每段停在意外的声音。结尾例外。");
  await b.type("id:studioQuestion", "/段尾 试写");
  await b.press("使用 /段尾落点");
  await b.press("预览对话输入");
  expect(
    b.texts().some((t) => t.includes("最近对话") && t.includes("结尾例外。")),
  ).toBe(true);
  expect(b.requests().length).toBe(0);
});

test("分组目录、提问和修改候选均需预览，答复和技能进入改稿请求，不改变原稿", async () => {
  const replies = [
    call("read_book", { view: "chapters" }),
    ask,
    call("read_chapter", { chapterId: "1", purpose: "revision" }),
    call("write_prose", { chapterId: "1", baseVersion: 0, title: "改开场" }),
    answer,
  ];
  const lib = initial();
  lib.books[0].chapters[0].body = "原文没有变";
  const a = await open("../../App.tsx", {
    ...base,
    storage: { "library.v1": JSON.stringify(lib) },
    network: { [route]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "/novel 改写第一章");
  await a.press("使用 /小说写作");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("询问作者");
  await a.press("灯塔");
  await a.press("提交回答");
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成改稿候选");
  expect(a.requests().length).toBe(4);
  await a.press("确认生成改稿候选");
  await a.waitFor("改稿候选 · 改开场");
  const final = JSON.parse(a.requests()[4].body!).messages.at(-1).content;
  expect(final.includes("灯塔")).toBe(true);
  expect(final.includes("只改作者指定")).toBe(true);
  await a.wait(410);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].body).toBe(
    "原文没有变",
  );
});

test("输入框 @ 引用来源已核对的本书资料，$ 选择技能，移除后预览失效", async () => {
  const lib = initial();
  const b = lib.books[0];
  b.cards.push(
    { kind: "角色", title: "船夫", content: "黄衣", removed: false },
    { kind: "角色", title: "船长", content: "不应带入", removed: true },
    {
      kind: "角色",
      title: "船医",
      content: "待核对",
      referenceId: 73,
      removed: false,
    },
  );
  const a = await open("../../App.tsx", {
    ...base,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "讨论这个故事 @船");
  await a.waitFor("引用 @船夫");
  expect(a.shows("引用 @船医")).toBe(false);
  expect(a.shows("引用 @船长")).toBe(false);
  await a.press("引用 @船夫");
  await a.waitFor("已引用 · 船夫 ×");
  expect(a.value("id:studioQuestion")).toBe("讨论这个故事 ");
  await a.type("id:studioQuestion", "$book");
  await a.press("使用 /建书策划");
  await a.press("预览对话输入");
  expect(
    a
      .texts()
      .some(
        (t) =>
          t.includes("最近对话") &&
          t.includes("黄衣") &&
          t.includes("建书策划") &&
          !t.includes("待核对"),
      ),
  ).toBe(true);
  await a.press("已引用 · 船夫 ×");
  expect(a.shows("确认本机生成")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("改稿仅回聊天文字时可确认补交一次，仍需对照后才采用", async () => {
  const a = await start([
    call("read_chapter", { chapterId: "1", purpose: "revision" }),
    answer,
    call("write_prose", { chapterId: "1", baseVersion: 0, title: "重新开场" }),
    answer,
  ]);
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("模型没有提交改稿候选");
  expect(a.requests().length).toBe(2);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
  await a.press("确认补交候选");
  await a.waitFor("确认生成改稿候选");
  expect(a.requests()[2].body!.includes("平台交付检查")).toBe(true);
  await a.press("确认生成改稿候选");
  await a.waitFor("改稿候选 · 重新开场");
  expect(a.requests()[3].body!.includes("平台交付检查")).toBe(false);
  expect(a.shows("确认采用候选正文")).toBe(false);
  await a.wait(380);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.chapters[0].body).toBe("原稿未动");
  expect(b.runs.length).toBe(1);
  expect(b.runs[0].outputTokens).toBe(26);
});

test("再次漏交停止，不把聊天文字当作定稿；只审稿时不补交", async () => {
  const a = await start([
    call("read_chapter", { chapterId: "1", purpose: "revision" }),
    answer,
    answer,
  ]);
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("确认补交候选");
  await a.press("确认补交候选");
  await a.waitFor(
    "模型未提交可采用的修改候选，正式正文没有改变。请重试本次改稿。",
  );
  expect(a.requests().length).toBe(3);
  expect(a.shows("确认补交候选")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
  const b = await start([
    call("read_chapter", { chapterId: "1", purpose: "review" }),
    answer,
  ]);
  await b.waitFor("本书工具 · 读取章节");
  await b.press("确认回传本次结果");
  await b.waitFor("海边开场。");
  expect(b.shows("确认补交候选")).toBe(false);
  expect(b.requests().length).toBe(2);
});

test("技能候选与暂停记录不会经正文工具的普通回复入口追加到稿件", async () => {
  const lib = initial();
  const book = lib.books[0];
  book.chapters[0].body = "正文";
  for (const [model, extra] of [
    ["技能测试", { skill: { name: "写景", description: "环境" } }],
    ["暂停测试", { paused: true, decisions: ["作者选了甲"] as string[] }],
  ] as const) {
    book.runs.push({
      task: "写作对话",
      model,
      turn: { thread: "1", question: "提问", ...extra },
      time: 1700000000000,
      inputTokens: 1,
      outputTokens: 1,
      applied: false,
      output: "仅供 Agent 查看",
    });
  }
  const a = await open("../../App.tsx", {
    ...base,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  expect(
    a
      .texts()
      .some(
        (t) =>
          t.startsWith("写作对话 · 技能测试") ||
          t.startsWith("写作对话 · 暂停测试"),
      ),
  ).toBe(false);
  expect(a.shows("追加本章")).toBe(false);
  await a.press("返回正文");
  expect(a.value("id:draft")).toBe("正文");
  expect(a.requests().length).toBe(0);
});

test("模型菜单跟随输入框宽度，选项与选中值使用模型 ID", async () => {
  const profiles = ["开篇助手", "长篇校对"].map((name, i) => ({
    code: "fixture-model-" + i,
    name,
    enabled: true,
    parameters: {},
    wait: 300,
  }));
  for (const width of [1150, 530]) {
    const a = await open("../../App.tsx", {
      ...base,
      width,
      storage: {
        "model.local.profiles.v1": JSON.stringify(profiles),
        "model.local.scene.agent_planner": width === 1150 ? profiles[0].code : "",
      },
    });
    await a.waitFor("尚未写入");
    await a.press("Agent 写作");
    if (width === 1150) await a.waitFor("fixture-model-0");
    const field = a.layout("id:agentModelAnchor")!;
    await a.press("切换对话模型");
    await a.waitFor("id:agentModelPicker");
    const menu = a.layout("id:agentModelPicker")!;
    expect(menu.width).toBe(field.width);
    expect(Math.abs(menu.x - field.x) < 1).toBe(true);
    expect(a.shows("长篇校对")).toBe(false);
    expect(a.shows("读取本机可用模型")).toBe(false);
    await a.type("id:agentModelSearch", "MODEL-1");
    expect(a.shows("id:agent-option-fixture-model-0")).toBe(false);
    await a.press("fixture-model-1");
    await a.waitFor("fixture-model-1");
    expect(a.shows("id:agentModelPicker")).toBe(false);
    if (width === 1150)
      expect(a.storage()["model.local.scene.agent_planner"]).toBe(profiles[1].code);
    expect(a.requests().length).toBe(0);
  }
});
