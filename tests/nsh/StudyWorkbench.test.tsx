import { studyPercent } from "../../src/core/studyWork";
import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";
import { projectZip } from "../../src/exchange/breakdown";

const prefs = { width: 1580, height: 780, platform: "macos" as const };
function story() {
  const library = initial();
  library.books[0].name = "雾港";
  library.books[0].chapters = [
    {
      ...chapter(1),
      title: "灯塔",
      body: Array.from({ length: 22 }, (_, i) => "段落" + (i + 1)).join("\n"),
    },
    { ...chapter(2), title: "木船", body: "夜幕降临" },
  ];
  return { "library.v1": JSON.stringify(library) };
}
const native = "POST http://127.0.0.1:11434/api/generate";
const analysis = {
  summary: "灯塔醒来",
  score: 4,
  golden: { hook300: "海边异响" },
  outline: [
    {
      title: "转折",
      text: "灯光重新亮起",
      startPara: 19,
      endPara: 21,
      tags: [{ text: "反转" }],
    },
    { title: "起笔", text: "出海", startPara: 1, endPara: 1 },
  ],
  rhythm: [{ label: "冲突", value: "强" }],
  setting: [{ name: "小岛", type: "地点" }],
  relations: [{ from: "船长", to: "水手", relation: "同伴" }],
};

test("竞品拆书入口、三栏工作台与解析双向定位，连续阅读及切章清除高亮", async () => {
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: story(),
    network: {
      [native]: { body: { done: true, response: JSON.stringify(analysis) } },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.waitFor("AI 深度拆书 · 洞察爆款逻辑");
  await a.waitFor("点击或拖拽文件到此处");
  await a.press("进入拆解工作台");
  await a.waitFor("雾港");
  await a.waitFor("解析面板");
  await a.waitFor("0 / 2 章 · 0%");
  for (const label of ["离线拆书笔记", "导出拆书 Markdown", "节奏对比", "未设置标签", "拆解本章", "项目交换"]) {
    expect(a.shows(label)).toBe(false);
  }
  const columns = [
    "id:studyDirectory",
    "id:studyReader",
    "id:studyInsights",
  ].map((id) => a.layout(id)!);
  expect(columns[0].x < columns[1].x && columns[1].x < columns[2].x).toBe(true);
  expect(columns[0].y === columns[2].y).toBe(true);
  expect(a.shows("返回")).toBe(false);
  await a.press("收起拆书侧栏");
  expect(a.shows("id:studyNavigation")).toBe(false);
  expect(a.shows("id:studyDirectory")).toBe(true);
  expect(a.layout("id:studyReader")!.width > columns[1].width).toBe(true);
  await a.press("展开拆书侧栏");
  await a.press("拆书历史");
  await a.waitFor("id:studySearch");
  await a.press("拆书工作台");
  expect(a.accessibility("id:studyChapter-1")?.selected).toBe(true);
  await a.type("id:studyModel", "fixture");
  await a.press("继续拆解");
  const confirm = a.layout("id:studyConfirm")!, panel = columns[2];
  expect(confirm.x >= panel.x && confirm.x + confirm.width <= panel.x + panel.width).toBe(true);
  expect(a.layout("id:studyReader")!.y).toBe(columns[1].y);
  expect(a.requests().length).toBe(0);
  await a.press("确认拆解");
  await a.waitFor("已保存 1 份拆解结果");
  await a.waitFor("黄金三章深拆");
  await a.waitFor("1 / 2 章 · 50%");
  await a.waitFor("灯塔醒来");
  expect(a.layout("id:studyNode-1")!.x >= panel.x).toBe(true);
  expect(a.shows("id:studyConfirm")).toBe(false);
  expect(a.shows("后页")).toBe(false);
  await a.press("id:studyNode-1");
  await a.waitFor("id:studyPassage-19-0");
  await a.wait(180);
  const line = a.layout("id:studyPassage-19-0")!, reader=a.layout("id:studyParagraphs")!;
  expect(line.y >= reader.y && line.y+line.height <= reader.y+reader.height).toBe(true);
  expect(a.accessibility("id:studyPassage-21-0")?.selected).toBe(true);
  expect(a.accessibility("id:studyPassage-22-0")?.selected).toBe(false);
  await a.press("取消高亮");
  await a.scroll("id:studyParagraphs", -1800);
  await a.waitFor("id:studyPassage-1-0");
  await a.press("id:studyPassage-1-0");
  expect(a.accessibility("id:studyNode-2")?.selected).toBe(true);
  await a.press("id:studyChapter-2");
  await a.waitFor("夜幕降临");
  expect(a.shows("灯塔醒来") || a.shows("取消高亮")).toBe(false);
  await a.press("继续拆解");
  expect(a.texts().some((t) => t.includes("第2章 · 共 4 字"))).toBe(true);
  await a.press("取消");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("每章爽点强度（1–5）");
  await a.waitFor("开篇三章");
  await a.press("id:studyBar-1");
  await a.waitFor("灯塔醒来");
  await a.press("id:studyFilter-已拆");
  expect(a.shows("id:studyChapter-2")).toBe(false);
  await a.press("id:studyFilter-待拆");
  expect(a.shows("id:studyChapter-2")).toBe(true);
  await a.press("id:studyFilter-全部");
  await a.press("id:studyMore");
  await a.press("拆解记录");
  await a.waitFor("历史拆解 · 1 条");
  expect(a.texts().some(t => t.includes('"summary"') || t.includes("### 剧情细纲"))).toBe(false);
  await a.press("查看原始结果");
  expect(a.texts().some(t => t.includes('"summary"'))).toBe(true);
  await a.press("返回解读");
  await a.press("保存为参考卡");
  await a.wait(360);
  await a.press("id:closeStudyRecords");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].cards.length).toBe(1);
  expect(a.requests().length).toBe(1);
  await a.press("新建拆书");
  await a.press("拆书历史");
  await a.waitFor("继续拆书 · 雾港");
  expect(a.texts().some((t) => t.includes("已拆解 1 / 2 章"))).toBe(true);
});

test("窄窗本地拖放拒绝链接和多文件，历史筛选仅允许回收导入项目且可取消", async () => {
  const library = initial();
  const imported = book(2);
  imported.name = "河滩";
  imported.localBookId = 2;
  imported.studySource = true;
  imported.chapters[0].body = "潮涌";
  library.books.push(imported);
  const a = await open("../../App.tsx", {
    ...prefs,
    width: 500,
    height: 475,
    storage: { "library.v1": JSON.stringify(library) },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  expect(a.layout("选择文件")?.clipped).toBe(false);
  await a.dropFiles("id:studyUpload", ["https://example.invalid/拒绝.txt"]);
  await a.waitFor("请一次拖入一个本地文档，暂不支持链接");
  await a.dropFiles("id:studyUpload", [
    "file:///unknown/a.txt",
    "file:///unknown/b.txt",
  ]);
  expect(a.shows("另建拆解作品")).toBe(false);
  await a.press("拆书历史");
  await a.type("id:studySearch", "找不到");
  await a.waitFor("没有匹配的拆书项目");
  await a.clear("id:studySearch");
  await a.press("删除");
  await a.press("取消删除");
  await a.press("继续拆书 · 河滩");
  await a.waitFor("潮涌");
  await a.press("解析");
  await a.waitFor("解析面板");
  await a.press("正文");
  await a.waitFor("潮涌");
  await a.press("新建拆书");
  await a.press("拆书历史");
  await a.waitFor("id:studySearch");
  await a.press("删除");
  await a.press("确认移入回收站");
  await a.waitFor("共 0 条记录");
  await a.wait(360);
  const stored = JSON.parse(a.storage()["library.v1"]);
  expect(stored.books.length).toBe(1);
  expect(stored.trash[0].book.chapters[0].body).toBe("潮涌");
  expect(a.requests().length).toBe(0);
});

test("拆书预览按目的地标记云端，取消确认不发送材料", async () => {
  const a = await open("../../App.tsx", { ...prefs, storage: story() });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "[远程:deepseek] example");
  await a.press("继续拆解");
  await a.waitFor("核对云端请求");
  expect(a.texts().some((t) => t.includes("云端 · DeepSeek"))).toBe(true);
  await a.press("取消");
  expect(a.shows("预览下一章拆解")).toBe(false);
  await a.press("继续拆解");
  await a.waitFor("核对云端请求");
  await a.press("取消");
  expect(a.requests().length).toBe(0);
});

test("工作台从项目交换另建后展示新书正文和目录，原本作品保留", async () => {
  const a = await open("../../App.tsx", { ...prefs, storage: story() });
  const other = book(3);
  other.name = "远山";
  other.chapters[0].body = "溪流过山";
  const zip = projectZip(other);
  a.onPick(() => [{ name: "合成拆书.zip", data: zip }]);
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("项目交换");
  await a.press("选择砚舟拆书 ZIP");
  await a.press("另建项目 1 · 远山 · 1 章");
  await a.waitFor("远山");
  await a.waitFor("溪流过山");
  await a.waitFor("已保存");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].name).toBe("雾港");
  expect(a.requests().length).toBe(0);
});

test("继续拆解优先当前章，失败行单独重试，批量估算与实际请求一致", async () => {
  const data = initial();
  data.books[0].chapters = Array.from({ length: 8 }, (_, i) => ({
    ...chapter(i + 1),
    title: "河岸" + (i + 1),
    body: i === 1 ? "" : "海浪" + (i + 1),
  }));
  let calls = 0;
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: { "library.v1": JSON.stringify(data) },
    network: {
      [native]: () => ({
        body: {
          done: true,
          response:
            ++calls === 1
              ? "bad"
              : JSON.stringify({ summary: "已拆章节", score: 3 }),
        },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.waitFor("8 章");
  await a.waitFor("本次将拆 5 章 · 约 15 字");
  await a.type("id:studyModel", "fixture");
  await a.press("id:studyChapter-8");
  await a.press("继续拆解");
  await a.waitFor("第8章 · 共 3 字");
  expect(a.requests().length).toBe(0);
  await a.press("确认拆解");
  await a.waitFor("结果格式无效");
  await a.waitFor("1 章失败");
  await a.waitFor("0 / 7 章 · 0%");
  expect(a.shows("id:studyRetry-8")).toBe(true);
  await a.press("id:studyChapter-1");
  await a.press("id:studyRetry-8");
  await a.waitFor("第8章 · 共 3 字");
  await a.press("确认拆解");
  await a.waitFor("已保存 1 份拆解结果");
  expect(a.shows("id:studyRetry-8")).toBe(false);
  await a.rightClick("id:studyChapter-8");
  await a.press("id:studyMenuAnalyze");
  await a.waitFor("暂无待拆章节");
  expect(a.shows("确认拆解")).toBe(false);
  await a.press("继续拆解");
  await a.waitFor("第1章 · 共 3 字");
  await a.press("取消");
  await a.press("id:studyFilter-已拆");
  await a.press("批量拆解后 5 章");
  await a.waitFor("第1、3、4、5、6章 · 共 15 字");
  await a.press("确认拆解");
  await a.waitFor("已保存 5 份拆解结果");
  expect(a.shows("id:studyBatch")).toBe(false);
  expect(a.enabled("继续拆解")).toBe(true);
  expect(a.requests().length).toBe(7);
  for (const [i, n] of [8, 8, 1, 3, 4, 5, 6].entries()) {
    expect(a.requests()[i].body!.includes("海浪" + n)).toBe(true);
  }
});

test("拆书右键按目标章节预览，保护原稿，删除拆解副本时回收并重置预览", async () => {
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: story(),
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.rightClick("id:studyChapter-2");
  await a.waitFor("id:studyMenuAnalyze");
  expect(a.shows("删除本章")).toBe(false);
  await a.press("id:studyMenuAnalyze");
  await a.waitFor("第2章 · 共 4 字");
  await a.press("取消");
  await a.press("新建拆书");
  a.onPick(() => [
    {
      name: "新港.txt",
      data: new TextEncoder().encode(
        "第一章 雾\n出海\n第二章 风\n回港\n第三章 夜\n停航",
      ),
    },
  ]);
  await a.press("选择文件");
  await a.waitFor("项目已创建");
  await a.press("进入拆解工作台");
  await a.waitFor("已保存");
  await a.press("id:studyChapter-2");
  await a.rightClick("id:studyChapter-2");
  await a.press("删除本章");
  await a.press("取消");
  expect(a.shows("id:studyChapter-3")).toBe(true);
  for (const n of [2, 2, 1]) {
    await a.rightClick("id:studyChapter-" + n);
    await a.press("删除本章");
    await a.press("确认删除");
    await a.waitFor("章节已移入回收站");
    await a.waitFor("已保存");
    if (n === 2)
      expect(a.accessibility("id:studyChapter-1")?.selected).toBe(true);
  }
  await a.waitFor("暂无章节");
  await a.wait(400);
  const lib = JSON.parse(a.storage()["library.v1"]);
  expect(lib.books[0].chapters[1].body).toBe("夜幕降临");
  expect(lib.books[1].chapters.length).toBe(0);
  expect(lib.books[1].sectionTrash.length).toBe(3);
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", { ...prefs, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("id:quick-竞品拆书");
  await b.waitFor("拆书历史");
});

test("无评分的原版章节卡按首个节点高亮，重叠段只归属首个节点", async () => {
  const response = {
    summary: "起雾",
    outline: [
      {
        title: "开场",
        text: "起雾遮住灯塔",
        startPara: 1,
        endPara: 2,
        tags: [
          { text: "悬念", tone: "hot" },
          { text: "暗示", tone: "key" },
        ],
      },
      { title: "回声", text: "岸上传来回声", startPara: 2, endPara: 3 },
    ],
  };
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: story(),
    network: {
      [native]: { body: { done: true, response: JSON.stringify(response) } },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "fixture");
  await a.press("继续拆解");
  await a.waitFor("确认拆解");
  expect(a.requests().length).toBe(0);
  await a.press("确认拆解");
  await a.waitFor("已保存 1 份拆解结果");
  const body = JSON.parse(a.requests()[0].body!);
  expect(body.system.includes('"golden"')).toBe(true);
  expect(
    body.prompt.startsWith(
      "【书名】\n雾港\n\n【章节】\n第1章《灯塔》\n\n【正文（段落已编号）】\n[1] 段落1\n[2] 段落2\n",
    ),
  ).toBe(true);
  expect(body.options.temperature).toBe(0.35);
  const selected = (n: number) =>
    a.accessibility("id:studyPassage-" + n + "-0")?.selected;
  await a.waitFor("悬念");
  await a.waitFor("暗示");
  await a.waitFor("1-2段");
  expect(selected(1)).toBe(true);
  expect(selected(2)).toBe(true);
  await a.press("id:studyNode-2");
  expect(selected(2)).toBe(false);
  expect(selected(3)).toBe(true);
  await a.press("id:studyPassage-2-0");
  expect(a.accessibility("id:studyNode-1")?.selected).toBe(true);
  await a.press("取消高亮");
  expect(selected(1)).toBe(false);
  await a.press("id:studyChapter-2");
  await a.press("id:studyChapter-1");
  expect(selected(1)).toBe(true);
});

test("工作台 Markdown 仅导出有效章节，普通拆书笔记保持独立",async()=>{
 const a=await open("../../App.tsx",{...prefs,storage:story(),network:{
 [native]:{body:{done:true,response:JSON.stringify(analysis)}}}});
 await a.waitFor("已保存");
 await a.press("id:quick-竞品拆书");
 await a.press("进入拆解工作台");
 await a.press("id:studyMore");
 await a.press("导出 Markdown");
 await a.waitFor("还没有已拆解的章节，先拆解后再导出");
 await a.press("收起导出结果");
 await a.type("id:studyModel","fixture");
 await a.press("继续拆解");
 await a.press("确认拆解");
 await a.waitFor("已保存 1 份拆解结果");
 await a.press("id:studyMore");
 await a.press("导出 Markdown");
 await a.waitFor("无文件目录，请全选复制并另存为 .md");
 const md=a.value("id:reportMarkdown")!;
 expect(md.startsWith("# 《雾港》拆书报告\n\n- 总字数：")).toBe(true);
 expect(md.includes("- 章节数：2\n- 已拆解：1 章\n\n## 第1章 灯塔\n\n**细纲**：灯塔醒来")).toBe(true);
 expect(md.includes("**关键节点**：")).toBe(true);
 expect(/夜幕降临|段落22|## 第2章/.test(md)).toBe(false);
 await a.press("收起导出结果");
 expect(a.shows("id:reportMarkdown")).toBe(false);
 expect(a.requests().length).toBe(1);
});

test("拆解工作台保留侧栏，窄窗可打开导航，切换布局不丢章节", async () => {
  const a = await open("../../App.tsx", {
    ...prefs,
    width: 1320,
    height: 875,
    storage: story(),
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.waitFor("解析面板");
  expect(a.shows("id:homeRail")).toBe(true);
  await a.press("id:studyChapter-2");
  for (const width of [1320, 1201, 1200, 1024, 901, 900, 780, 500, 1320]) {
    await a.setViewport(width, 875);
    await a.wait(75);
    const [header, dir, reader, panel] = [
      "studyHeader",
      "studyDirectory",
      "studyReader",
      "studyInsights",
    ].map((id) => a.layout("id:" + id)!);
    const railWidth = width > 1024 ? 56 : 0;
    const navigation = width >= 1100 ? 164 : 0;
    expect(header.x).toBe(railWidth + 16 + navigation);
    expect(header.width).toBe(width - railWidth - 32 - navigation);
    if (width >= 900) expect(reader.y === dir.y && reader.x > dir.x).toBe(true);
    if (width >= 780) {
      expect(panel.y === reader.y && panel.x >= reader.x + reader.width - 1).toBe(true);
      expect(a.layout("id:studyParagraphs")!.width > reader.width - 60).toBe(true);
      expect(a.layout("id:studyInsightBody")!.width > panel.width - 60).toBe(true);
      expect(panel.width >= 276 && panel.width <= 360).toBe(true);
    } else {
      await a.press("解析");
      await a.waitFor("解析面板");
      await a.press("展开拆书目录");
      await a.press("id:studyChapter-2");
      await a.waitFor("夜幕降临");
    }
    expect(a.shows("id:homeRail")).toBe(railWidth > 0);
    if (!railWidth) expect(a.shows("打开导航")).toBe(true);
  }
  await a.press("继续拆解");
  await a.waitFor("第2章 · 共 4 字");
  await a.press("取消");
  await a.press("新建拆书");
  await a.waitFor("id:homeRail");
  await a.waitFor("选择文件");
  expect(a.requests().length).toBe(0);
});

test("运行中离开工作台可查看历史，回到同一章不重复发请求", async () => {
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: story(),
    network: {
      [native]: () => ({
        body: '{"done":true,"response":',
        parts: [
          {
            body: JSON.stringify(JSON.stringify({ summary: "船已入港" })) + "}",
            delay: 1400,
          },
        ],
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "fixture");
  await a.press("id:studyChapter-2");
  await a.press("继续拆解");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 1");
  expect(a.layout("id:studyInsightTask")!.x >= a.layout("id:studyInsights")!.x).toBe(true);
  await a.press("新建拆书");
  await a.waitFor("《雾港》正在后台拆解");
  await a.press("拆书历史");
  await a.waitFor("拆解中");
  await a.press("继续拆书 · 雾港");
  await a.waitFor("停止拆解");
  expect(a.accessibility("id:studyChapter-2")?.selected).toBe(true);
  await a.press("新建拆书");
  await a.press("拆书历史");
  await a.waitFor("已拆解 1 / 2 章 · 50%");
  await a.press("继续拆书 · 雾港");
  await a.press("id:studyChapter-2");
  await a.waitFor("船已入港");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("夜幕降临")).toBe(true);
});

test("从默认拆书模型搜索切换，实际请求使用新 ID，重置不改默认", async () => {
  const profiles = ["alpha", "beta"].map(code => ({
    code, name: "配置-" + code, enabled: true, parameters: {}, wait: 120,
  }));
  const a = await open("../../App.tsx", {
    ...prefs, storage: { ...story(), "model.local.profiles.v1": JSON.stringify(profiles),
      "model.local.scene.analysis": "alpha", "model.local.scene.agent_indexer": "beta" },
    network: { [native]: { body: { done: true, response: JSON.stringify(analysis) } } },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.waitFor("alpha");
  await a.press("继续拆解");
  expect(a.shows("查看完整指令")).toBe(false);
  await a.press("查看材料");
  expect(a.texts().some(t => t.includes("段落12"))).toBe(true);
  expect(a.texts().some(t => t.includes('"outline"'))).toBe(false);
  await a.press("查看完整指令");
  expect(a.texts().some(t => t.includes('"outline"'))).toBe(true);
  await a.press("返回材料预览");
  await a.press("切换拆书模型");
  await a.waitFor("id:studyModelSearch");
  expect(a.layout("id:studyModelPicker")!.width).toBe(a.layout("id:studyModelAnchor")!.width);
  await a.type("id:studyModelSearch", "BET");
  expect(a.shows("id:study-option-alpha")).toBe(false);
  await a.press("id:study-option-beta");
  expect(a.shows("确认拆解")).toBe(false);
  await a.press("继续拆解");
  await a.press("确认拆解");
  await a.waitFor("灯塔醒来");
  expect(JSON.parse(a.requests()[0].body!).model).toBe("beta");
  await a.press("切换拆书模型");
  await a.waitFor("恢复默认模型");
  await a.press("恢复默认模型");
  await a.waitFor("alpha");
  expect(a.storage()["model.local.scene.analysis"]).toBe("alpha");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("切换 Agent 索引模型");
  await a.waitFor("id:studyIndex-option-alpha");
  await a.press("id:studyIndex-option-alpha");
  expect(a.storage()["model.local.scene.agent_indexer"]).toBe("beta");
});

test("长书完成首章即可辨认进度，全部拆完才显示百分之百", () => {
  expect(studyPercent(1, 500)).toBe("0.2%");
  expect(studyPercent(1, 2000)).toBe("<0.1%");
  expect(studyPercent(1999, 2000)).toBe("99.9%");
  expect(studyPercent(2000, 2000)).toBe("100%");
});
