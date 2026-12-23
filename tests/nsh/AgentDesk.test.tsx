import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
const opts = { width: 1216, height: 780, platform: "macos" as const };
test("Agent 独立技能页导入、启停、改写内置和恢复默认都需确认", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.press("本书技能库");
  const source =
    "---\nname: voice\nmetadata:\n  display-name: 海风\ndescription: 适用于海边片段\n---\n只写潮声。";
  a.onPick(() => [
    { name: "SKILL.md", data: new TextEncoder().encode(source) },
  ]);
  await a.press("导入 SKILL.md");
  await a.waitFor("保存技能");
  expect(a.value("id:skillName")).toBe("海风");
  expect(a.value("id:skillSummary")).toBe("适用于海边片段");
  expect(a.value("id:skillBody")).toBe("只写潮声。");
  await a.press("取消编辑技能");
  expect(a.shows("选用技能 · 海风")).toBe(false);
  await a.press("导入 SKILL.md");
  await a.waitFor("保存技能");
  await a.press("保存技能");
  await a.press("停用 · 建书策划");
  expect(a.shows("选用技能 · 建书策划")).toBe(false);
  await a.press("恢复默认 · 建书策划");
  await a.press("确认恢复默认");
  await a.waitFor("选用技能 · 建书策划");
  await a.press("选用技能 · 海风");
  await a.waitFor("本轮技能 · 海风 ×");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "海面");
  await a.keyboard.press("mod+enter");
  await a.waitFor("确认请求工具对话");
  expect(a.texts().some((s) => s.includes("只写潮声。"))).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("确认请求工具对话")).toBe(false);
  expect(a.value("id:studioQuestion")).toBe("海面");
  expect(a.requests().length).toBe(0);
});
test("Agent 选择同名作品须核对输入，切换后引用、问题与预览全部清空", async () => {
  const lib = initial();
  lib.books[0].name = "归航";
  lib.books.push({ ...book(2), name: "归航", localBookId: 2 });
  lib.lastBookId = 2;
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "第一本的提问");
  await a.press("选择作品");
  await a.press("归航 #2");
  await a.press("取消切换");
  expect(a.value("id:studioQuestion")).toBe("第一本的提问");
  await a.press("归航 #2");
  await a.press("确认切换作品");
  await a.waitFor("已保存");
  expect(a.value("id:studioQuestion")).toBe("");
  expect(JSON.parse(a.storage()["library.v1"]!).index).toBe(1);
  await a.type("id:studioQuestion", "第二本的提问");
  await a.keyboard.press("mod+k");
  await a.waitFor("全部分组");
  expect(a.shows("id:globalSearch")).toBe(false);
  await a.keyboard.press("mod+n");
  expect(a.value("id:studioQuestion")).toBe("");
  expect(a.requests().length).toBe(0);
});
