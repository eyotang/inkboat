import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
const route = "POST http://127.0.0.1:11434/api/generate";
const card = (n: number) => JSON.stringify({ summary: "卡片" + n, score: 3 });
function seed() {
  const lib = initial();
  lib.books[0].chapters = Array.from({ length: 10 }, (_, i) => ({
    ...chapter(1),
    title: "同题",
    volume: i < 8 ? "海岸" : "外海",
    body: i === 2 ? "" : "海浪" + (i + 1),
  }));
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function launch(
  storage: Record<string, string>,
  answers: string[],
  slow = false,
) {
  const a = await open("../../App.tsx", {
    storage,
    width: 500,
    height: 475,
    platform: "macos",
    network: {
      [route]: () => {
        const response = answers.shift() || "unexpected";
        return slow
          ? {
              body: '{"done":true,"response":',
              parts: [{ body: JSON.stringify(response) + "}", delay: 420 }],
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
test("跨页选章按原序号发送，空章跳过，筛选不扩大选区", async () => {
  const a = await launch(seed(), [card(2), card(9)]);
  await a.press("筛选与选章");
  await a.type("id:studyFind", "外海");
  await a.press("选第9章");
  await a.clear("id:studyFind");
  await a.press("选第2章");
  expect(a.shows("选第3章")).toBe(false);
  await a.press("预览所选 2 章");
  await a.waitFor("第2、9章 · 共 6 字");
  expect(a.requests().length).toBe(0);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 2 份拆解结果");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[0].body!.includes("海浪2")).toBe(true);
  expect(a.requests()[1].body!.includes("海浪9")).toBe(true);
  await a.press("已拆 2");
  expect(a.shows("选第1章")).toBe(false);
  await a.press("待拆 7");
  expect(a.shows("选第2章")).toBe(false);
});
test("中途失败只重试未完成的选章，重开不自动请求", async () => {
  const a = await launch(seed(), [card(2), "bad output private", card(6)]);
  await a.press("筛选与选章");
  for (const i of [2, 4, 6]) await a.press("选第" + i + "章");
  await a.press("预览所选 3 章");
  await a.press("确认结构化生成");
  await a.waitFor(
    "已完成 2 / 3 · 模型未返回有效的 JSON · 第4章失败，可单独重试",
  );
  expect(a.requests().length).toBe(3);
  expect(a.requests()[2].body!.includes("海浪6")).toBe(true);
  const saved = a.storage();
  expect(saved["library.v1"]!.includes("bad output private")).toBe(false);
  const b = await launch(saved, [card(4)]);
  await b.press("筛选与选章");
  await b.press("失败 1");
  await b.waitFor("重试第4章");
  await b.press("预览续拆 1 章");
  expect(b.requests().length).toBe(0);
  await b.press("确认结构化生成");
  await b.waitFor("已保存 1 份拆解结果");
  expect(b.requests().length).toBe(1);
  expect(b.requests()[0].body!.includes("海浪4")).toBe(true);
  const lib = JSON.parse(b.storage()["library.v1"]!);
  expect(lib.books[0].runs.length).toBe(3);
  expect(lib.books[0].chapters.some((c: any) => c.studyWork)).toBe(false);
});
test("模型等待时已有可恢复断点，未返回章节改稿后退出旧队列", async () => {
  const a = await launch(seed(), [card(1)], true);
  await a.press("预览待拆 5 章");
  await a.press("确认结构化生成");
  await a.wait(110);
  expect(a.shows("拆解中断，可重试")).toBe(false);
  const saved = a.storage();
  await a.press("停止后续生成并丢弃本次返回");
  await a.wait(470);
  const lib = JSON.parse(saved["library.v1"]!);
  expect(lib.books[0].chapters.filter((c: any) => c.studyWork).length).toBe(5);
  lib.books[0].chapters[0].body = "改稿";
  const raw = JSON.stringify(lib);
  const b = await launch({ "library.v1": raw, "library.v1.backup": raw }, []);
  await b.press("筛选与选章");
  await b.press("失败 4");
  await b.waitFor("拆解中断，可重试");
  await b.press("预览续拆 4 章");
  await b.waitFor("第2、4、5、6章 · 共 12 字");
  expect(b.requests().length).toBe(0);
});
test("重试失败不毁掉已有卡，重开可以定位重试", async () => {
  const a = await launch(seed(), [card(1), "错误"]);
  await a.press("预览本章结构化拆解");
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  await a.press("预览重新拆解本章");
  await a.press("确认结构化生成");
  await a.waitFor("已完成 0 / 1 · 模型未返回有效的 JSON");
  const b = await launch(a.storage(), [card(11)]);
  await b.waitFor("卡片1");
  await b.press("筛选与选章");
  await b.press("失败 1");
  await b.press("重试第1章");
  expect(b.requests().length).toBe(0);
  await b.press("确认结构化生成");
  await b.waitFor("卡片11");
  expect(b.requests().length).toBe(1);
});
test("未拆完只输出阶段报告，重开后保留已拆章号且不发未选正文", async () => {
  const a = await launch(seed(), [
    card(4),
    JSON.stringify({
      editorNotes: "仅第4章",
      pacingCurve: [{ chapterNo: 4, score: 3 }],
    }),
  ]);
  await a.press("筛选与选章");
  await a.press("选第4章");
  await a.press("预览所选 1 章");
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  await a.press("全书报告");
  expect(a.shows("预览结构化全书报告")).toBe(false);
  await a.press("预览阶段报告");
  await a.waitFor("仅使用第4章的分析结果");
  expect(a.requests().length).toBe(1);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  expect(a.requests()[1].body!.includes("卡片4")).toBe(true);
  expect(a.requests()[1].body!.includes("海浪")).toBe(false);
  const b = await launch(a.storage(), []);
  await b.press("导出拆书 Markdown");
  const md = b.value("id:reportMarkdown")!;
  expect(md.includes("## 阶段报告 · 第4章")).toBe(true);
  expect(md.includes("## 全书报告")).toBe(false);
  expect(b.requests().length).toBe(0);
});
test("跨页选择上限，修改选择后旧确认不可用", async () => {
  const a = await launch(seed(), []);
  await a.press("筛选与选章");
  for (const i of [1, 2, 4, 5, 6]) await a.press("选第" + i + "章");
  await a.press("下一页章节");
  expect(a.shows("选第7章")).toBe(false);
  await a.press("预览所选 5 章");
  await a.waitFor("确认结构化生成");
  await a.press("清空选择");
  expect(a.shows("确认结构化生成")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("长章只发前400段，容错后的节点与角色名单在重开后保留", async () => {
  const lib = JSON.parse(seed()["library.v1"]);
  const b = lib.books[0];
  b.studySource = true;
  b.studyProject = {
    id: 921,
    author: "",
    mood: "",
    tags: [],
    names: ["江叔"],
    created: "",
    updated: "",
  };
  b.chapters[0].body = [
    ...Array.from({ length: 400 }, (_, i) => "海浪" + (i + 1)),
    "尾段不得发送",
  ].join("\n");
  const raw = JSON.stringify(lib);
  const reply = {
    outline: [
      {},
      {
        title: "入港",
        startPara: 0,
        endPara: "3.2",
        tags: [{}, { text: "开篇" }],
      },
    ],
    relations: [
      { from: "江叔", to: "沈青", relation: "船客" },
      { from: "沈青", to: "顾晚" },
    ],
  };
  const a = await launch({ "library.v1": raw, "library.v1.backup": raw }, [
    "<think>样例不入库</think>分析如下：" + JSON.stringify(reply) + "。",
  ]);
  await a.press("预览本章结构化拆解");
  await a.waitFor("第1章共401段，本次仅发送前400段");
  expect(a.requests().length).toBe(0);
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  const prompt = JSON.parse(a.requests()[0].body!).prompt;
  expect(prompt.includes("[400] 海浪400")).toBe(true);
  expect(prompt.includes("尾段不得发送")).toBe(false);
  const stored = a.storage();
  expect(stored["library.v1"]!.includes("样例不入库")).toBe(false);
  const saved = JSON.parse(stored["library.v1"]!).books[0];
  expect(saved.studyProject.names.join(",")).toBe("江叔,沈青,顾晚");
  expect(saved.studyProject.updated.length > 0).toBe(true);
  expect(JSON.parse(saved.runs[0].output).outline[0].id).toBe(2);
  const again = await launch(stored, []);
  await again.waitFor("查看原文 · 入港 · 第1–3段");
  expect(again.requests().length).toBe(0);
});
test("重拆过程中手动停止恢复上次成功卡，未请求的章节回到待拆", async () => {
  const a = await launch(seed(), [card(1), card(11)], true);
  await a.press("预览本章结构化拆解");
  await a.press("确认结构化生成");
  await a.waitFor("已保存 1 份拆解结果");
  await a.press("筛选与选章");
  await a.press("选第1章");
  await a.press("选第2章");
  await a.press("预览所选 2 章");
  await a.press("确认结构化生成");
  await a.waitFor("正在生成 1 / 2");
  await a.wait(80);
  await a.press("停止后续生成并丢弃本次返回");
  await a.waitFor("已取消，保留已完成的章节卡");
  await a.wait(500);
  expect(a.requests().length).toBe(2);
  await a.waitFor("已拆 1");
  await a.waitFor("待拆 8");
  await a.waitFor("失败 0");
  const b = await launch(a.storage(), []);
  await b.waitFor("卡片1");
  expect(b.shows("预览续拆 2 章")).toBe(false);
  expect(b.requests().length).toBe(0);
});
