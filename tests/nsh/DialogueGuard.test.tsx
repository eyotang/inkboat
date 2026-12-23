import { test, open, expect } from "nsh/test";
const opts = { platform: "macos" as const, width: 1100, height: 920 };
const route = "POST http://127.0.0.1:11434/api/generate";
function fixture(removed: boolean) {
  const books = ["甲", "乙"].map((name, i) => ({
    name,
    index: 0,
    notes: "设定" + name,
    chapters: [{ title: "序", body: "正文" + name, history: [] }],
    cards: [{ kind: "角色", title: "船夫", content: "资源甲", removed: false }],
    agentContext: { 记忆: "记忆甲", 故事状态: "状态甲", 技能指令: "技能甲" },
    runs: ["1", "2"].map((thread) => ({
      model: name + thread,
      task: "写作对话",
      turn: { thread, question: "原问" + name + thread, removed },
      time: 1700000000000,
      inputTokens: 1,
      outputTokens: 1,
      output: "原答" + name + thread,
      applied: false,
    })),
  }));
  const raw = JSON.stringify({ index: 0, books });
  return { "library.v1": raw, "library.v1.backup": raw };
}
for (const target of ["追加本章", "追加设定"])
  test("回收阻断" + target, async () => {
    const a = await open("../../App.tsx", { ...opts, storage: fixture(false) });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.press("工具");
    await a.press(
      "写作对话 · 甲1 · 1 / 1 待查看 · " +
        new Date(1700000000000).toLocaleString(),
    );
    await a.waitFor(target);
    await a.keyboard.press("mod+k");
    await a.type("id:globalQuery", "Agent 写作");
    await a.keyboard.press("enter");
    await a.press("搜索与管理对话 >> nth=1");
    await a.press("回收对话 · 原问甲1 >> nth=1");
    await a.waitFor("已保存");
    await a.press("关闭搜索");
    if (!a.shows("id:localModel")) await a.press("工具");
    await a.waitFor("id:localModel");
    console.log(target, "回收后可见", a.shows(target));
    if (a.shows(target)) await a.press(target);
    await a.waitFor("已保存");
    const books = JSON.parse(a.storage()["library.v1"]).books;
    console.log(
      books[0].chapters[0].body,
      books[0].notes,
      books[0].runs[0].applied,
    );
    expect(books[0].runs[0].turn.removed).toBe(true);
    expect(books[0].runs[0].applied).toBe(false);
    expect(books[0].chapters[0].body).toBe("正文甲");
    expect(books[0].notes).toBe("设定甲");
    expect(books[0].runs[1].turn.removed).toBe(false);
    expect(books[1].runs[0].turn.removed).toBe(false);
    expect(a.shows(target)).toBe(false);
    expect(a.shows("原答甲1")).toBe(false);
    const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
    await cold.waitFor("已保存");
    await cold.press("继续写作");
    await cold.press("工具");
    await cold.press("拆解与写作对话");
    await cold.press("搜索与管理对话");
    await cold.press("对话回收站");
    await cold.press("恢复对话 · 原问甲1");
    await cold.waitFor("原答甲1");
    await cold.waitFor("已保存");
    expect(cold.shows(target)).toBe(false);
    expect(
      JSON.parse(cold.storage()["library.v1"]).books[0].runs[0].turn.removed,
    ).toBe(false);
    expect(cold.requests().length).toBe(0);
  });
for (const mode of ["新段", "改写", "重选", "顺序"])
  test("请求归属 " + mode, async () => {
    let n = 0;
    const a = await open("../../App.tsx", {
      ...opts,
      storage: fixture(true),
      network: {
        [route]: () =>
          ++n === 1
            ? { body: '{"done":true,"response":', parts: [{ body: '"首答"}', delay: 950 }] }
            : { body: { done:true,response: "次答" } },
      },
    });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.press("工具");
    await a.type("id:localModel", "fixture");
    await a.press("拆解与写作对话");
    await a.press("记忆、故事状态与写作资源");
    for (const label of [
      "带入记忆",
      "带入故事状态",
      "带入技能指令",
      "带入资源 · 船夫",
    ])
      await a.press(label);
    await a.type("id:studioQuestion", "首问");
    await a.press("预览对话输入");
    await a.press("确认本机生成");
    await a.waitFor("正在生成");
    if (mode === "顺序") await a.waitFor("首答");
    if (mode === "新段") await a.press("新对话");
    else await a.clear("id:studioQuestion");
    await a.type("id:studioQuestion", "次问");
    if (mode === "重选") {
      if (!a.shows("带入记忆") && !a.shows("移除记忆"))
        await a.press("记忆、故事状态与写作资源");
      if (a.shows("移除记忆")) await a.press("移除记忆");
      await a.press("带入记忆");
    }
    await a.wait(1100);
    expect(a.requests().length).toBe(1);
    expect(a.value("id:studioQuestion")).toBe("次问");
    await a.press("预览对话输入");
    await a.press("确认本机生成");
    await a.waitFor("次答");
    await a.waitFor("已保存");
    const rows = JSON.parse(a.storage()["library.v1"]).books[0].runs;
    const payload = a.requests()[1].body!;
    console.log(
      mode,
      rows[1].turn.thread,
      rows[0].turn.thread,
      a.requests()[0].body,
      payload,
    );
    expect(rows[1].turn.thread === rows[0].turn.thread).toBe(mode !== "新段");
    for (const k of ["首问", "首答"])
      expect(payload.includes(k)).toBe(mode !== "新段");
    for (const k of ["记忆甲", "状态甲", "技能甲", "资源甲"]) {
      expect(a.requests()[0].body!.includes(k)).toBe(true);
      expect(payload.includes(k)).toBe(mode === "重选" && k === "记忆甲");
    }
    const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
    await cold.waitFor("已保存");
    await cold.press("继续写作");
    await cold.press("工具");
    await cold.press("拆解与写作对话");
    await cold.waitFor("次答");
    expect(cold.shows("首答")).toBe(mode !== "新段");
  });
test("同号跨书等待不改乙书草稿", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: fixture(false),
    network: {
      [route]: () =>
        ++n === 1
          ? { body: '{"done":true,"response":', parts: [{ body: '"甲迟答"}', delay: 950 }] }
          : { body: { done:true,response: "乙答" } },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("拆解与写作对话");
  await a.type("id:studioQuestion", "甲问");
  await a.press("预览对话输入");
  await a.press("确认本机生成");
  await a.waitFor("正在生成");
  await a.press("书架");
  await a.press("乙");
  await a.press("工具");
  await a.press("拆解与写作对话");
  await a.type("id:studioQuestion", "乙问");
  await a.wait(1100);
  expect(a.value("id:studioQuestion")).toBe("乙问");
  expect(a.requests().length).toBe(1);
  await a.press("预览对话输入");
  await a.press("确认本机生成");
  await a.waitFor("乙答");
  await a.waitFor("已保存");
  const books = JSON.parse(a.storage()["library.v1"]).books;
  console.log(
    "同号跨书",
    books.map((b: any) => b.runs[0].turn),
    a.requests()[1].body,
  );
  expect(books[0].runs[0].output).toBe("甲迟答");
  expect(books[1].runs[0].output).toBe("乙答");
  expect(a.requests()[1].body!.includes("甲")).toBe(false);
});
