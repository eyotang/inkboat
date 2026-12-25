import { open, test, expect } from "nsh/test";
import { book, chapter, initial } from "../../src/core/library";
import { projectZip } from "../../src/exchange/breakdown";

const opts = { width: 756, height: 475, platform: "macos" as const };
test("500 点宽从全局搜索直达拆书工作台各页，未确认不请求", async () => {
  const a = await open("../../App.tsx", { ...opts, width: 500, storage: sample() });
  await a.waitFor("继续写作");
  for (const [query, tab] of [
    ["竞品拆书", "章节卡"],
    ["节奏对比", "节奏对比"],
    ["全书报告", "全书报告"],
    ["拆书 ZIP", "项目交换"],
  ]) {
    await a.keyboard.press("mod+k");
    await a.type("id:globalQuery", query);
    await a.keyboard.press("enter");
    await a.waitFor(tab === "章节卡" ? "id:studyReader" : tab);
    await a.press("关闭搜索");
  }
  expect(a.requests().length).toBe(0);
});
const route = "POST http://127.0.0.1:11434/api/generate";
function sample() {
  const lib = initial(),
    b = lib.books[0];
  b.name = "渡口";
  b.studyNotes = { 编辑手记: "私人手记" };
  b.chapters = Array.from({ length: 2 }, () => ({
    ...chapter(1),
    title: "渡口",
    body: "船靠岸\n少年离船",
    studyNotes: { 人物关系: "私人卡片" },
  }));
  const other = book(2);
  other.localBookId = 2;
  other.name = "渡口";
  other.chapters[0].pace = 3;
  other.chapters[0].body = "其他作品正文";
  lib.books.push(other);
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const card = (title: string, score = 4) =>
  JSON.stringify({
    summary: title,
    score,
    outline: [
      {
        title: "登岸",
        startPara: 2,
        endPara: 2,
        text: "场景切换",
        tags: [{ text: "开篇" }],
      },
    ],
    rhythm: [{ label: "转折", value: "强", desc: "靠岸" }],
    setting: [{ name: "码头", type: "地点" }],
    relations: [{ from: "甲", to: "乙", relation: "师徒" }],
    golden: { hook300: "雾起" },
  });
const report = JSON.stringify({
  editorNotes: "首尾呼应",
  outlineRecovery: [
    { stage: "启程", chapters: "1-2", goal: "回乡", payoff: "归来" },
  ],
  characterArcs: [{ name: "少年", keyChapters: [2], arc: "成长" }],
  foreshadowLedger: [
    { item: "船票", plantChapter: 1, payoffChapter: 2, status: "recovered" },
  ],
  pacingCurve: [
    { chapterNo: 1, score: 4 },
    { chapterNo: 2, score: 1 },
  ],
  reusableTechniques: ["重复意象"],
});
async function launch(
  storage: Record<string, string>,
  answers: string[],
  slow = false,
) {
  let i = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    storage,
    network: {
      [route]: () => {
        const response = answers[i++] || "unexpected";
        return slow
          ? {
              body: '{"done":true,"response":',
              parts: [{ body: JSON.stringify(response) + "}", delay: 380 }],
            }
          : { body: { done: true, response } };
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "mock");
  await a.press("拆解与写作对话");
  await a.press("结构化拆书");
  return a;
}
test("同名同文批量拆解、原文定位、全书字段、复开和跨书对比", async () => {
  const a = await launch(sample(), [card("解析甲"), card("解析乙", 1), report]);
  await a.press("预览待拆 2 章");
  expect(a.requests().length).toBe(0);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 2 份拆解结果");
  await a.waitFor("解析甲");
  await a.press("查看原文 · 登岸 · 第2段");
  await a.waitFor("少年离船");
  await a.press("2 ✓");
  await a.waitFor("解析乙");
  await a.press("全书报告");
  await a.press("预览结构化全书报告");
  expect(a.requests().length).toBe(2);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  await a.waitFor("首尾呼应");
  expect(a.requests().length).toBe(3);
  for (const req of a.requests())
    expect(/私人|其他作品正文/.test(req.body!)).toBe(false);
  expect(a.requests()[2].body!.includes("少年离船")).toBe(false);
  const b = await launch(a.storage(), []);
  await b.press("导出拆书 Markdown");
  const md = b.value("id:reportMarkdown")!;
  for (const v of [
    "解析甲",
    "解析乙",
    "师徒",
    "开篇",
    "少年 · 成长",
    "第1章埋设 · 第2章回收",
    "重复意象",
    "雾起",
  ])
    expect(md.includes(v)).toBe(true);
  expect(md.includes("私人")).toBe(false);
  await b.press("节奏对比");
  await b.press("对比 · 渡口 #2");
  expect(b.texts().some((x) => x.includes("3/5 · 手评"))).toBe(true);
  expect(b.texts().some((x) => x.includes("1/5 · 章节卡"))).toBe(true);
  expect(b.requests().length).toBe(0);
});
test("失败不计进度，重开续拆剩余一章", async () => {
  const a = await launch(sample(), [card("第一张"), "非 JSON"]);
  await a.press("预览待拆 2 章");
  await a.press("确认结构化生成");
  await a.waitFor("已完成 1 / 2 · 模型未返回有效的 JSON · 第2章失败，可单独重试");
  const b = await launch(a.storage(), [card("第二张")]);
  await b.press("预览待拆 1 章");
  await b.press("确认结构化生成");
  await b.waitFor("已保存 1 份拆解结果");
  expect(b.requests().length).toBe(1);
  expect(JSON.parse(b.storage()["library.v1"]!).books[0].runs.length).toBe(2);
});
test("预览后同文调序使整批确认失效", async () => {
  const a = await launch(sample(), []);
  await a.press("预览待拆 2 章");
  await a.press("章下移");
  await a.press("确认结构化生成");
  await a.waitFor("已完成 0 / 2 · 章节内容或顺序已变化，请重新预览");
  expect(a.requests().length).toBe(0);
});
test("取消时丢弃迟到回复并停止后续生成", async () => {
  const a = await launch(sample(), [card("迟答")], true);
  await a.press("预览待拆 2 章");
  await a.press("确认结构化生成");
  await a.wait(75);
  await a.press("停止拆解");
  await a.wait(550);
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()["library.v1"]!).books[0].runs.length).toBe(0);
});
test("拆书 ZIP 选择确认前不写入，另建后原书不变", async () => {
  const a = await launch(sample(), []),
    b = book(9);
  b.name = "海岛";
  b.chapters[0].body = "合成来稿";
  const bytes = projectZip(b);
  a.onPick(() => [{ name: "拆书.zip", data: bytes }]);
  await a.press("项目交换");
  await a.press("选择砚舟拆书 ZIP");
  await a.waitFor("另建项目 1 · 海岛 · 1 章");
  expect(JSON.parse(a.storage()["library.v1"]!).books.length).toBe(2);
  await a.press("另建项目 1 · 海岛 · 1 章");
  await a.waitFor("已保存");
  const lib = JSON.parse(a.storage()["library.v1"]!);
  expect(lib.books.length).toBe(3);
  expect(lib.books[lib.index].chapters[0].body).toBe("合成来稿");
  expect(lib.books[0].studyNotes.编辑手记).toBe("私人手记");
  expect(a.requests().length).toBe(0);
});

test("拆解预览与已授权请求使用相同自定义指令，两种结构与温度分开核对", async () => {
  const lib = JSON.parse(sample()["library.v1"]);
  lib.promptEdits = {
    "breakdown.system": {
      text: "按原文佐证 {{JSON形状}} {{补充要求}}",
      temperature: 0,
    },
    "breakdown.chapterTask": { text: "解释开场动作" },
    "breakdown.goldenNote": { text: "单列开场悬念" },
    "breakdown.reportTask": { text: "归纳叙事起伏" },
  };
  const raw = JSON.stringify(lib);
  const a = await launch({ "library.v1": raw, "library.v1.backup": raw }, [
    card("开场一"),
    card("开场二"),
    report,
  ]);
  await a.press("预览待拆 2 章");
  expect(a.requests().length).toBe(0);
  await a.press("查看完整指令");
  expect(
    a.texts().some((t) => t.includes("单列开场悬念") && t.includes("温度 0")),
  ).toBe(true);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 2 份拆解结果");
  await a.press("全书报告");
  await a.press("预览结构化全书报告");
  expect(a.texts().some((t) => t.includes("归纳叙事起伏"))).toBe(true);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  expect(a.requests().length).toBe(3);
  for (const [i, row] of a.requests().entries()) {
    const data = JSON.parse(row.body!);
    expect(data.options.temperature).toBe(0);
    expect((i === 2 ? data.prompt : data.system).includes("按原文佐证")).toBe(
      true,
    );
    expect(data.prompt.includes("解释开场动作")).toBe(i !== 2);
    expect(data.prompt.includes("归纳叙事起伏")).toBe(i === 2);
    expect(data.prompt.includes("少年离船")).toBe(i !== 2);
    expect(/私人|其他作品正文/.test(row.body!)).toBe(false);
  }
});

test("批量拆解完成首章后停止，续拆仅请求剩余章节", async () => {
  const a = await launch(
    sample(),
    [card("首章已保存"), card("旧请求"), card("续拆成功")],
    true,
  );
  await a.press("预览待拆 2 章");
  await a.press("确认结构化生成");
  await a.waitUntil(() => a.requests().length === 2);
  await a.press("停止拆解");
  await a.waitFor("已取消，保留已完成的章节卡");
  await a.wait(450);
  const runs = () => JSON.parse(a.storage()["library.v1"]).books[0].runs;
  expect(runs().length).toBe(1);
  expect(runs()[0].output.includes("首章已保存")).toBe(true);
  await a.press("预览待拆 1 章");
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  expect(a.requests().length).toBe(3);
  expect(a.requests()[2].body).toBe(a.requests()[1].body);
  expect(runs().length).toBe(2);
  expect(runs()[0].output.includes("续拆成功")).toBe(true);
});
