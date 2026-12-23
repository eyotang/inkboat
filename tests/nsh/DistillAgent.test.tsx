import { test, open, expect } from "nsh/test";
import { book, chapter, initial, decode } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";
const chat = "POST http://127.0.0.1:11434/api/chat";
const generate = "POST http://127.0.0.1:11434/api/generate";
const skill = "雨夜远景";
const opts = { platform: "macos" as const, width: 962, height: 700 };
function call(name: string, args: object) {
  return {
    done: true,
    done_reason: "stop",
    message: {
      role: "assistant",
      content: "",
      tool_calls: [{ function: { name, arguments: args } }],
    },
  };
}
const catalog = call("read_breakdown", { projectId: "2" });
const request = call("run_distillation", {
  projectId: "2",
  chapterIds: ["2"],
  skillName: skill,
  calibration: 2,
});
const sample = "一阵急雨落在旧船窗上。\n远山——又在水雾里消失了。";
function fixture(custom = false) {
  const l = initial(),
    ref = book(2);
  l.books[0].chapters[0].body = "作者私人草稿";
  ref.name = "山雨";
  ref.localBookId = 2;
  ref.studySource = true;
  ref.notes = "参考书未授权设定";
  ref.chapters = [
    { ...chapter(1), title: "清晨", body: "未选章节禁止发送" },
    {
      ...chapter(2),
      title: "渡船",
      body: sample + "\n作者有话说：附言禁止发送",
    },
  ];
  l.books.push(ref);
  if (custom)
    l.promptEdits["distillation.system"] = {
      text: "用证据区分叙事节奏 {{JSON形状}} {{补充要求}}",
      temperature: 0,
    };
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const answers = [
  {
    summary: "雨落船窗，远山消失。",
    samples: [{ scene: "开场", from: 1, to: 2, text: "模型伪造的样本" }],
  },
  { pitch: "山间夜雨", rules: { appeal: "用环境转变牵引视线" } },
  {
    cards: [
      {
        dimension: "句段呼吸",
        observation: "先写声音，再写远景",
        use: "由近及远",
        boundary: "适合独处",
        evidence: [{ chapter: 2, quote: "一阵急雨落在旧船窗上。" }],
      },
      {
        dimension: "情绪呈现",
        observation: "模型编造的讲法",
        use: "引用不存在的句子",
        evidence: [{ chapter: 2, quote: "船上出现了第三个人。" }],
      },
    ],
  },
  { items: [{ id: "t2", contexts: "打断视线" }] },
  { items: [] },
].map((item) => JSON.stringify(item));
const epilogue = "雨夜远景技能已整理，可以在本书选用。";
async function start(custom = false) {
  const replies = [
      catalog,
      request,
      { done: true, message: { role: "assistant", content: epilogue } },
    ],
    local = [...answers];
  const a = await open("../../App.tsx", {
    ...opts,
    storage: fixture(custom),
    network: {
      [chat]: () => ({ body: replies.shift() }),
      [generate]: () => ({
        body: { done: true, response: local.shift() ?? "unexpected" },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "只用《山雨》第二章蒸馏雨夜远景技能。");
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取拆书资料");
  await a.press("确认回传本次结果");
  await a.waitFor("确认文风蒸馏范围");
  expect(a.requests().length).toBe(2);
  expect(a.requests().some((r) => r.body!.includes("一阵急雨"))).toBe(false);
  expect(a.texts().join("").includes("校准集 0 章")).toBe(true);
  expect(a.texts().join("").includes("渡船")).toBe(true);
  return a;
}
test("确定蒸馏范围后只用所选章，保存技能并重开，按来源和版本审核原文回传", async () => {
  const a = await start();
  await a.press("开始蒸馏");
  await a.waitFor("查看任务");
  await a.press("查看任务");
  await a.waitFor("已添加至本书技能库");
  await a.waitFor(epilogue);
  await a.waitFor("id:agentEvent");
  expect(a.texts().some((s) => s.includes("请用一两句话向作者说明"))).toBe(
    false,
  );
  await a.press("收起任务");
  await a.press("查看技能");
  await a.waitFor("id:agentTaskResult");
  await a.waitFor("已添加至本书技能库");
  await a.press("收起任务结果");
  expect(a.texts().join("").includes("任务编号 research-")).toBe(false);
  await a.press("复制回复 >> nth=0");
  await a.waitFor("回复已复制");
  await a.wait(420);
  expect(a.requests().length).toBe(2 + answers.length + 1);
  const follow = a.requests().at(-1)!.body!;
  expect(follow.includes("文风蒸馏已完成")).toBe(true);
  expect(follow.includes("一阵急雨")).toBe(false);
  expect(a.requests()[2].body!.includes("一阵急雨")).toBe(true);
  expect(
    a
      .requests()
      .some((r) =>
        /作者私人草稿|未选章节禁止发送|附言禁止发送|未授权设定/.test(r.body!),
      ),
  ).toBe(false);
  const { books } = decode(a.storage()["library.v1"]!);
  const task = books[0].researchTasks![0],
    installed = books[0].skills[0];
  expect(task.kind).toBe("distillation");
  expect(task.status).toBe("completed");
  expect(!!task.continuedAt).toBe(true);
  expect(books[0].runs[0].output).toBe(epilogue);
  const receipt = books[0].runs.find((r) => r.agentTaskId === task.id)!;
  expect(receipt.output.includes("任务编号 " + task.id)).toBe(true);
  expect(a.clipboard()).toBe(receipt.output);
  expect(task.cache === undefined).toBe(true);
  expect(books[1].skills.length).toBe(0);
  expect(books[0].chapters[0].body).toBe("作者私人草稿");
  expect(installed.name).toBe(skill);
  const examples = installed.files!.find(
    (f) => f.path === "references/examples.json",
  )!.content;
  const structure = installed.files!.find(
    (f) => f.path === "references/structure.json",
  )!.content;
  const profile = JSON.parse(examples);
  expect(profile.source.projectId).toBe(2);
  expect(profile.source.title).toBe("山雨");
  expect(profile.source.chapters.length).toBe(1);
  expect(profile.samples[0].chapterNo).toBe(2);
  expect(profile.samples[0].text).toBe(sample);
  expect(profile.cards.length).toBe(1);
  expect(profile.cards[0].evidence[0].para).toBe(1);
  expect(JSON.stringify(installed).includes("模型伪造")).toBe(false);
  const version = studyHash(examples + "\n" + structure);
  const replies = [
    call("read_style_examples", { skill, sampleId: "s1", version }),
    {
      done: true,
      done_reason: "stop",
      message: { role: "assistant", content: "出处已核对。" },
    },
  ];
  const b = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: { [chat]: () => ({ body: replies.shift() }) },
  });
  await b.waitFor("已保存");
  await b.press("模型管理");
  await b.press("id:models-more");
  await b.type("id:localModel", "fixture");
  await b.press("书架");
  await b.press("Agent 写作");
  await b.type("id:studioQuestion", "请读取刚蒸馏的雨夜远景样本。");
  await b.press("预览本书工具对话");
  await b.press("确认请求工具对话");
  await b.waitFor("本书工具 · 取文风样本");
  expect(b.requests().length).toBe(1);
  expect(b.requests()[0].body!.includes("一阵急雨")).toBe(false);
  await b.press("确认回传本次结果");
  await b.waitFor("出处已核对。");
  const result = JSON.parse(
    JSON.parse(b.requests()[1].body!).messages.at(-1).content,
  );
  expect(result.version).toBe(version);
  expect(result.sample.from).toBe("第2章《渡船》第 1–2 段");
  expect(result.sample.text).toBe(sample);
  expect(result.cards[0].includes("由近及远")).toBe(true);
});
test("拒绝范围确认不发送原文，不保存任务或技能", async () => {
  const a = await start();
  await a.press("取消工具对话");
  expect(a.requests().length).toBe(2);
  const owner = decode(a.storage()["library.v1"]!).books[0];
  expect(owner.skills.length).toBe(0);
  expect(owner.researchTasks?.length ?? 0).toBe(0);
});

test("用户设定的蒸馏指令与零温度用于每次受审任务调用，不进入会话续答", async () => {
  const a = await start(true);
  await a.press("开始蒸馏");
  await a.waitFor(epilogue);
  const sent = a.requests();
  expect(sent.length).toBe(2 + answers.length + 1);
  for (const row of sent.slice(2, -1)) {
    const payload = JSON.parse(row.body!);
    expect(payload.options.temperature).toBe(0);
    expect(payload.prompt.includes("用证据区分叙事节奏")).toBe(true);
    expect(
      /未选章节禁止发送|作者私人草稿|参考书未授权设定/.test(row.body!),
    ).toBe(false);
  }
  expect(sent.at(-1)!.body!.includes("用证据区分叙事节奏")).toBe(false);
});
