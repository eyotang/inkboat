import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";

const opts = { width: 1100, height: 990, platform: "macos" as const };
async function notes(count = 2) {
  const lib = initial(),
    b = lib.books[0];
  b.chapters = Array.from({ length: count }, () => ({
    ...chapter(1),
    title: "渡口",
    body: "潮汐",
  }));
  b.index = count - 1;
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("拆解与写作对话");
  await a.press("离线拆书笔记");
  return a;
}
test("同名同文章上移后保持卡片归属", async () => {
  const a = await notes();
  await a.type("id:note0", "甲卡");
  await a.press("下一张章节卡");
  await a.type("id:note0", "乙卡");
  await a.press("章上移");
  await a.type("id:note0", "续");
  await a.waitFor("已保存");
  const b = JSON.parse(a.storage()["library.v1"]!).books[0];
  expect(b.chapters[0].studyNotes.剧情细纲).toBe("乙卡续");
  expect(b.chapters[1].studyNotes.剧情细纲).toBe("甲卡");
  await a.waitFor("1 / 2 · 第一卷 · 渡口");
});
test("调序使复制框失效或更新", async () => {
  const a = await notes();
  await a.type("id:note0", "甲卡");
  await a.press("下一张章节卡");
  await a.type("id:note0", "乙卡");
  await a.press("导出笔记 Markdown");
  await a.press("章上移");
  await a.waitFor("已保存");
  const visible = a.value("id:journalMarkdown");
  await a.press("导出笔记 Markdown");
  const latest = a.value("id:journalMarkdown")!;
  expect(latest.indexOf("乙卡") < latest.indexOf("甲卡")).toBe(true);
  expect(!visible || visible === latest).toBe(true);
});
test("跳过第二章的评分在 Markdown 渲染后保留第三章", async () => {
  const a = await notes(3);
  await a.press("强度 1");
  await a.press("下一张章节卡");
  await a.press("下一张章节卡");
  await a.press("强度 5");
  await a.press("全书手记");
  await a.press("导出笔记 Markdown");
  expect(a.value("id:journalMarkdown")!.includes("- 第3章")).toBe(true);
  expect(a.requests().length).toBe(0);
});
