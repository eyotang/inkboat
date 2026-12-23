import { open, test, expect } from "nsh/test";
const opts = { width: 1120, height: 850, platform: "macos" as const };
test("四步暂存、重开生成确认、建书、续写重开", async () => {
  let a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "工作流建书");
  await a.keyboard.press("enter");
  await a.press("新建工作流草稿");
  await a.press("下一步");
  await a.waitFor("请填写方向和灵感");
  await a.type("id:plan-direction", "冒险");
  await a.type("id:plan-idea", "孤岛");
  await a.press("下一步");
  for (const [key, v] of [
    ["platform", "连载"],
    ["reader", "青年"],
    ["genre", "奇幻"],
    ["model", "fixture"],
  ])
    await a.type("id:plan-" + key, v);
  await a.press("下一步");
  await a.type("id:plan-intro", "陌生港口");
  await a.press("暂存并收起");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  console.log(JSON.parse(a.storage()["library.v1"]).books[0].plans);
  a = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "潮汐\n渡口\n归来" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("四步工作流建书");
  await a.press("续跑 1 · 孤岛");
  await a.press("预览本步生成输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("已填入，可修改");
  expect(a.requests()[0].body!.includes("奇幻")).toBe(true);
  await a.press("下一步");
  await a.press("预览本步生成输入");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送到本机模型");
  await a.waitFor("已填入，可修改");
  expect(a.value("id:plan-settings")).toBe("潮汐\n渡口\n归来");
  await a.type("id:plan-settings", "合成设定");
  await a.press("预览后台细纲输入");
  expect(a.requests().length).toBe(2);
  await a.press("确认发送到本机模型");
  await a.waitFor("细纲已填入，可修改");
  expect(a.requests()[2].body!.includes("合成设定")).toBe(true);
  await a.press("按方案建书并编辑");
  await a.type("id:draft", "松涛");
  await a.waitFor("已保存");
  const rows = JSON.parse(a.storage()["library.v1"]).books;
  expect(rows[0].plans[0].created).toBe(true);
  expect(rows[0].runs.length).toBe(3);
  expect(rows[0].runs[1].applied).toBe(true);
  expect(rows[1].runs.length).toBe(0);
  expect(rows[1].profile.category).toBe("奇幻");
  expect(rows[1].profile.platform).toBe("连载");
  expect(rows[1].profile.intro).toBe("陌生港口");
  expect(rows[1].cards[0].content).toBe("潮汐\n渡口\n归来");
  expect(rows[1].notes).toBe("潮汐\n渡口\n归来合成设定");
  expect(rows[1].chapters[1].title).toBe("归来");
  const next = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("松涛");
});
test("连续输入后无目标退格仍作用在当前建书字段", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "工作流建书");
  await a.keyboard.press("enter");
  await a.press("新建工作流草稿");
  for (const [key, value] of [
    ["direction", "冒险"],
    ["idea", "孤岛"],
    ["platform", "连载"],
    ["reader", "青年"],
    ["genre", "奇幻"],
    ["model", "fixture"],
    ["outline", "海风\n渡口"],
    ["settings", "海港"],
    ["details", "遇险"],
  ]) {
    const id = "id:plan-" + key;
    await a.type(id, value + "测试");
    await a.keyboard.press("backspace");
    await a.keyboard.press("backspace");
    console.log(key, a.value(id));
    expect(a.value(id)).toBe(value);
    if (["idea", "model", "outline"].includes(key)) await a.press("下一步");
  }
  expect(a.requests().length).toBe(0);
});

for (const change of [true, false])
  test("后台细纲" + (change ? "迟到不覆盖" : "收起后回读"), async () => {
    const row = {
      direction: "冒险",
      idea: "渡口",
      platform: "连载",
      reader: "青年",
      genre: "奇幻",
      model: "fixture",
      step: 3,
      outline: "海上\n离港",
      settings: "有风",
      created: false,
    };
    const raw = JSON.stringify({
      index: 0,
      books: [
        {
          name: "港口",
          notes: "",
          plans: [row],
          index: 0,
          chapters: [{ title: "序", body: "", history: [] }],
        },
      ],
    });
    const a = await open("../../App.tsx", {
      ...opts,
      storage: { "library.v1": raw, "library.v1.backup": raw },
      network: {
        "POST http://127.0.0.1:11434/api/generate": {
          body: '{"done":true,"response":',
          parts: [{ body: '"远方来信"}', delay: 450 }],
        },
      },
    });
    await a.waitFor("已保存");
    await a.keyboard.press("mod+k");
    await a.type("id:globalQuery", "工作流建书");
    await a.keyboard.press("enter");
    await a.press("续跑 1 · 渡口");
    await a.press("预览后台细纲输入");
    await a.press("确认发送到本机模型");
    await a.waitFor("细纲生成中，可暂存并收起");
    if (change) await a.type("id:plan-details", "手填稿");
    await a.press("暂存并收起");
    await a.wait(950);
    const owner = JSON.parse(a.storage()["library.v1"]).books[0];
    console.log("后台返回", owner.plans[0].details, owner.runs.length);
    expect(owner.plans[0].details).toBe(change ? "手填稿" : "远方来信");
    expect(owner.runs.length).toBe(change ? 0 : 1);
  });
test("同名工作流取消删除、确认、重开保留成书和其他方案", async () => {
  const plan = {
    direction: "海",
    idea: "归航",
    step: 3,
    platform: "甲",
    reader: "乙",
    genre: "丙",
    model: "",
    outline: "港\n章",
    settings: "岸",
    created: true,
  };
  const raw = JSON.stringify({
    index: 0,
    books: [
      {
        name: "原书",
        index: 0,
        notes: "",
        chapters: [{ body: "甲", title: "序", history: [] }],
        plans: [plan, { ...plan, created: false, direction: "陆" }],
      },
      {
        name: "港",
        index: 0,
        notes: "",
        chapters: [{ body: "成书正文", title: "章", history: [] }],
      },
    ],
  });
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("四步工作流建书");
  await a.press("删除方案 1");
  await a.press("保留方案");
  expect(a.shows("复制已建书方案 1 · 归航")).toBe(true);
  await a.press("删除方案 1");
  await a.press("确认删除方案");
  await a.waitFor("已保存");
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("工具");
  await b.press("四步工作流建书");
  await b.press("续跑 1 · 归航");
  await b.press("上一步");
  await b.press("上一步");
  await b.press("上一步");
  expect(b.value("id:plan-direction")).toBe("陆");
  expect(JSON.parse(a.storage()["library.v1"]).books[1].chapters[0].body).toBe(
    "成书正文",
  );
});

test("首页即开即填，按定位预览灵感，采纳前不覆盖并可跨步回看", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    width: 1320,
    storage: { "model.local.scene.plan": "fixture" },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "天河倒灌，守夜人收到来自明日的信。" },
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("工作流建书");
  await a.waitFor("灵感输入");
  expect(a.storage()["library.v1"] === undefined).toBe(true);
  expect(a.value("id:plan-platform")).toBe("番茄小说");
  expect(a.value("id:plan-genre")).toBe("玄幻");
  expect(a.value("id:plan-model")).toBe("fixture");
  expect(a.layout("id:plan-platform")?.clipped).toBe(false);
  expect(a.layout("id:plan-model")?.clipped).toBe(false);
  await a.press("id:plan-pick-platform");
  await a.press("晋江文学城");
  await a.type("id:plan-idea", "一封信");
  await a.press("随机来一个");
  expect(a.requests().length).toBe(0);
  await a.press("取消发送");
  await a.press("扩展成灵感");
  await a.press("确认发送到本机模型");
  await a.waitFor("AI 生成结果");
  expect(a.requests()[0].body!.includes("晋江文学城")).toBe(true);
  expect(a.requests()[0].body!.includes("一封信")).toBe(true);
  expect(a.value("id:plan-idea")).toBe("一封信");
  await a.press("关闭预览");
  await a.press("AI优化");
  await a.press("确认发送到本机模型");
  await a.waitFor("AI 生成结果");
  await a.press("采用");
  const text = "天河倒灌，守夜人收到来自明日的信。";
  expect(a.value("id:plan-idea")).toBe(text);
  await a.press("下一步");
  expect(a.value("id:plan-sellingPoint")).toBe(text);
  await a.press("生成设定");
  await a.waitFor("首行书名，其后每行一个章题");
  await a.press("创作方向与灵感");
  expect(a.value("id:plan-idea")).toBe(text);
  await a.press("保存当前进度");
  await a.waitFor("已保存");
  const owner = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(owner.plans.length).toBe(1);
  expect(owner.runs[0].applied).toBe(true);
  expect(owner.runs[1].applied).toBe(false);
});

test("窄窗原稿保护，预览变更即失效，迟到回复不写入", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    width: 500,
    height: 760,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"done":true,"response":',
        parts: [{ body: '"迟到灵感"}', delay: 450 }],
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("工作流建书");
  await a.waitFor("灵感输入");
  await a.type("id:plan-model", "fixture");
  await a.type("id:plan-idea", "保护草稿");
  await a.press("按当前定位生成灵感");
  await a.type("id:plan-idea", "甲");
  expect(a.shows("确认发送到本机模型")).toBe(false);
  expect(a.requests().length).toBe(0);
  await a.press("按当前定位生成灵感");
  await a.press("确认发送到本机模型");
  await a.type("id:plan-idea", "乙");
  await a.wait(850);
  expect(a.shows("AI 生成结果")).toBe(false);
  expect(a.value("id:plan-idea")).toBe("保护草稿甲乙");
  const owner = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(owner.runs.length).toBe(0);
});
test("工作流首页方向栏、灵感输入、下一步在 1440 × 960 的布局", async () => {
  const a = await open("../../App.tsx", { ...opts, width: 1440, height: 960 });
  await a.waitFor("尚未写入");
  await a.press("工作流建书");
  await a.waitFor("灵感输入");
  const platform = a.layout("id:plan-platform")!;
  const reader = a.layout("id:plan-reader")!;
  const tags = a.layout("id:plan-tags")!;
  const idea = a.layout("id:plan-idea")!;
  const next = a.layout("下一步")!;
  expect(reader.y).toBe(platform.y);
  expect(tags.y).toBe(platform.y);
  expect(reader.width < platform.width && platform.width < tags.width).toBe(
    true,
  );
  expect(idea.width > 620 && idea.width < 660).toBe(true);
  expect(idea.y > 370 && idea.y < 420).toBe(true);
  expect(a.layout("AI 灵感辅助")!.x > idea.x + idea.width).toBe(true);
  expect(next.clipped).toBe(false);
  expect(next.y > 890).toBe(true);
  expect(a.layout("保存当前进度")!.y).toBe(next.y);
  expect(a.shows("id:plan-direction")).toBe(false);
  await a.press("方向补充");
  await a.type("id:plan-direction", "海");
  expect(a.value("id:plan-direction")).toBe("海");
});
