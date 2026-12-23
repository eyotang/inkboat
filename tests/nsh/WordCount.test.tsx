import { open, expect, test } from "nsh/test";
import { book, chapter, initial, decode } from "../../src/core/library";
function fixture() {
  const data = initial(),
    b = data.books[0];
  b.name = "旧港";
  b.chapters[0].body = "海，A！";
  b.chapters.push({ ...chapter(2), body: "江。" });
  data.preferences.wordCountMode = "text";
  return data;
}
const options = { platform: "macos" as const, width: 1512, height: 875 };
async function start(data = fixture(), width = 1512) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...options,
    width,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  return a;
}
test("正文、目录、状态条和书架统一按不含标点显示，悬停查看两种口径不影响原文", async () => {
  const a = await start();
  await a.press("继续写作");
  await a.waitFor("本章 2 字 · 全书 3 字");
  await a.waitFor("id:directory-words-0");
  await a.waitFor("id:statusWordCount");
  expect(a.accessibility("id:statusWordCount")?.label).toBe("本章不含标点：2");
  await a.hover("id:statusWordCount");
  await a.wait(620);
  expect(a.accessibility("id:directory-words-0")?.name).toBe("2");
  await a.waitFor("含标点：4 字");
  await a.waitFor("不含标点：2 字");
  expect(a.value("id:draft")).toBe("海，A！");
  expect(a.requests().length).toBe(0);
});
test("切换统计口径不触碰旧账，编辑新稿时含标点和不含标点同时计入，重启可用", async () => {
  const d = fixture();
  d.books[0].chapters[0].body = "";
  const a = await start(d, 1120);
  await a.press("继续写作");
  await a.type("id:draft", "甲，乙！");
  await a.waitFor("本章 2 字 · 全书 3 字");
  await a.waitFor("已保存");
  const current = () => decode(a.storage()["library.v1"]).books[0].chapters[0];
  const before = current();
  expect(Object.values(before.days).join()).toBe("4");
  expect(Object.values(before.textStats!.days).join()).toBe("2");
  await a.press("工具");
  await a.press("含标点");
  await a.waitFor("本章 4 字 · 全书 6 字");
  await a.waitFor("已保存");
  expect(JSON.stringify(current().textStats)).toBe(
    JSON.stringify(before.textStats),
  );
  expect(JSON.stringify(current().days)).toBe(JSON.stringify(before.days));
  const cold = await open("../../App.tsx", { ...options, storage: a.storage() });
  await cold.waitFor("已保存");
  await cold.press("码字统计");
  await cold.waitFor("统计口径：含标点");
  await cold.waitFor("今日概览 · 共 4 字");
  await cold.press("返回首页");
  await cold.press("继续写作");
  await cold.waitFor("本章 4 字 · 全书 6 字");
  expect(cold.accessibility("id:statusWordCount")?.label).toBe("本章含标点：4");
  expect(cold.requests().length).toBe(0);
});
test("旧数据缺少不含标点的历史值时显示占位符，切换到新作品只统计该书", async () => {
  const d = fixture(),
    today = new Date();
  const key = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  d.books[0].chapters[0].days[key] = 5;
  d.books[0].chapters[0].aiDays[key] = 1;
  const fresh = book(2);
  fresh.name = "船闸";
  d.books.push(fresh);
  const a = await start(d);
  await a.press("码字统计");
  await a.waitFor("统计口径：不含标点 · 部分旧记录无法补算，缺失值显示「—」");
  await a.waitFor("今日概览 · 共 — 字");
  await a.waitFor("近 7 天 · 其他输入 — · 模型采纳 —");
  expect(a.texts().some((t) => /null|NaN|undefined/.test(t))).toBe(false);
  await a.press("选择作品");
  await a.press("船闸");
  await a.waitFor("今日概览 · 共 0 字");
  await a.waitFor("统计口径：不含标点");
  expect(a.requests().length).toBe(0);
});
