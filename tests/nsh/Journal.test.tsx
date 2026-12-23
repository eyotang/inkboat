import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
test("纯离线拆书笔记同名分章、全书字段、强度曲线、重开与导出", async () => {
  const lib = initial(),
    c = lib.books[0].chapters[0];
  c.body = "私稿";
  lib.books[0].chapters.push({ ...chapter(1), body: c.body });
  const raw = JSON.stringify(lib);
  const launch = async (storage: Record<string, string>) => {
    const a = await open("../../App.tsx", { width: 850, height: 680, storage });
    await a.waitFor("已保存");
    await a.press("继续写作");
    await a.press("工具");
    await a.press("拆解与写作对话");
    await a.press("离线拆书笔记");
    return a;
  };
  const a = await launch({ "library.v1": raw, "library.v1.backup": raw });
  await a.type("id:note0", "海边重逢");
  await a.press("强度 4");
  await a.press("下一张章节卡");
  expect(a.value("id:note0")).toBe("");
  await a.type("id:note0", "回港");
  await a.press("强度 2");
  await a.press("全书手记");
  await a.type("id:note0", "节奏放缓");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  const b = await launch(a.storage());
  expect(b.value("id:note0")).toBe("海边重逢");
  await b.press("导出笔记 Markdown");
  const text = b.value("id:journalMarkdown")!;
  for (const t of ["海边重逢", "回港", "节奏放缓", "4/5", "2/5"])
    expect(text.includes(t)).toBe(true);
  expect(text.includes("私稿")).toBe(false);
  await b.press("导出拆书 Markdown");
  await b.waitFor("暂无有效拆解，请先拆解章节");
  expect(b.requests().length).toBe(0);
});
test("手记不随自动拆解请求外发", async () => {
  const lib = initial(),
    book = lib.books[0],
    c = book.chapters[0];
  c.body = "合成段落";
  book.studyNotes = { 编辑手记: "隐私手记" };
  c.studyNotes = { 剧情细纲: "隐私细纲" };
  const raw = JSON.stringify(lib),
    a = await open("../../App.tsx", {
      width: 850,
      height: 680,
      storage: { "library.v1": raw, "library.v1.backup": raw },
      network: {
        "POST http://127.0.0.1:11434/api/generate": {
          body: { done: true, response: "解析结果" },
        },
      },
    });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "mock");
  await a.press("拆解与写作对话");
  await a.press("预览下一章拆解");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机生成");
  await a.waitFor("解析结果");
  const text = a.requests()[0].body!;
  expect(text.includes("合成段落")).toBe(true);
  expect(text.includes("隐私")).toBe(false);
});
