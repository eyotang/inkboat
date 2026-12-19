import { open, test, expect } from "nsh/test";
const opts = { width: 1120, height: 850, platform: "macos" as const };
test("四步暂存、重开生成确认、建书、续写重开", async () => {
  let a = await open("./App.tsx", opts);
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
  await a.press("暂存并收起");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  console.log(JSON.parse(a.storage()["library.v1"]).books[0].plans);
  a = await open("./App.tsx", {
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
  expect(rows[1].cards[0].content).toBe("潮汐\n渡口\n归来");
  expect(rows[1].notes).toBe("潮汐\n渡口\n归来合成设定");
  expect(rows[1].chapters[1].title).toBe("归来");
  const next = await open("./App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("松涛");
});
test("连续输入后无目标退格仍作用在当前建书字段", async () => {
  const a = await open("./App.tsx", opts);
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
    const a = await open("./App.tsx", {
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
  const a = await open("./App.tsx", {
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
  const b = await open("./App.tsx", { ...opts, storage: a.storage() });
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
