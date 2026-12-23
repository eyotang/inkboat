import { open, test, expect } from "nsh/test";
import { initial, chapter, type DocumentNode } from "../../src/core/library";

const opts = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  network: {},
};
const first = "🌊晚风，雷管。",
  second = "清晨，风暴。",
  third = "又是雷管。";
const text = [first, second, third].join("\n");
function fixture() {
  const data = initial();
  data.preferences.terms = "风暴";
  data.preferences.termTypes = { 风暴: 3 };
  const c = data.books[0].chapters[0];
  c.body = text;
  const doc: DocumentNode = {
    type: "doc",
    content: text.split("\n").map((t) => ({
      type: "paragraph",
      content: [{ type: "text", text: t, marks: [{ type: "bold" }] }],
    })),
  };
  c.rich = doc;
  c.formatted = { body: c.body, doc };
  data.books[0].chapters.push({ ...chapter(2), body: "灯影。" });
  return data;
}
async function launch(data = fixture(), width = 1216, height = 780) {
  const a = await open("../../App.tsx", {
    ...opts,
    width,
    height,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
function context(a: App) {
  return a.texts().find((t) => /^第 \d+ 行 · /.test(t)) ?? "";
}
test("检查本章按 UTF-16 顺序前后循环，按词定位，直接交给查找替换，保持原标记与历史", async () => {
  const data = fixture(),
    a = await launch(data);
  await a.waitFor("敏感词: 3 处");
  await a.press("id:sensitiveStatus");
  await a.waitFor("本章 3 处 · 2 个词");
  await a.waitFor("雷管 × 2 · 首见第 1 行");
  await a.waitFor("风暴 × 1 · 首见第 2 行");
  expect(a.shows("暴力血腥")).toBe(true);
  expect(a.shows("赌毒违禁")).toBe(true);
  await a.press("id:sensitivePrevious");
  expect(context(a).startsWith("第 3 行")).toBe(true);
  await a.press("id:sensitiveNext");
  expect(context(a).startsWith("第 1 行")).toBe(true);
  await a.press("id:sensitiveNext");
  expect(context(a).includes("「风暴」")).toBe(true);
  await a.press("id:sensitiveHit-雷管");
  expect(context(a).startsWith("第 1 行")).toBe(true);
  await a.press("id:sensitiveHit-雷管");
  expect(context(a).startsWith("第 3 行")).toBe(true);
  await a.press("id:sensitiveFind");
  await a.waitFor("2/2");
  expect(a.value("id:find")).toBe("雷管");
  expect(a.value("id:draft")).toBe(text);
  await a.wait(500);
  const before = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(before.history).toEqual([]);
  expect(before.formatted).toEqual(data.books[0].chapters[0].formatted);
  await a.type("id:replacement", "海灯");
  await a.press("替换当前匹配");
  expect(a.value("id:draft")).toBe(first + "\n" + second + "\n又是海灯。");
  await a.keyboard.press("escape");
  await a.waitFor("敏感词: 2 处");
  await a.press("id:chapter-1");
  await a.waitFor("敏感词: 正常");
  await a.press("敏感词");
  await a.waitFor("本章未命中");
  expect(a.enabled("id:sensitiveNext")).toBe(false);
  expect(a.enabled("id:sensitiveFind")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("词库管理支持回车、类别、停用、恢复及删除，重开保留并立即重新检查", async () => {
  const a = await launch();
  await a.press("敏感词");
  await a.press("id:sensitiveManage");
  await a.waitFor("id:lexiconWord");
  await a.type("id:lexiconWord", "风");
  await a.keyboard.press("enter");
  await a.waitFor("词条至少两个字：单字几乎必然整篇误报");
  await a.clear("id:lexiconWord");
  await a.type("id:lexiconWord", "晚风");
  await a.press("id:lexiconType");
  await a.press("色情低俗 >> nth=1");
  await a.press("id:lexiconAdd");
  await a.waitFor("已添加「晚风」");
  await a.waitFor("敏感词: 4 处");
  await a.press("雷管");
  await a.waitFor("敏感词: 2 处");
  await a.type("id:lexiconWord", "雷管");
  await a.keyboard.press("enter");
  await a.waitFor("「雷管」是内置词，已恢复启用");
  await a.waitFor("敏感词: 4 处");
  await a.press("id:lexiconRemove-风暴");
  await a.press("id:sensitiveManage");
  await a.waitFor("本章 3 处 · 2 个词");
  expect(a.shows("色情低俗")).toBe(true);
  expect(a.value("id:writingTerms")).toBe("晚风");
  await a.keyboard.press("escape");
  await a.waitFor("已保存");
  const stored = JSON.parse(a.storage()["library.v1"]);
  expect(stored.preferences.termTypes).toEqual({ 晚风: 2 });
  expect(stored.preferences.disabledTerms).toEqual([]);
  expect(stored.books[0].chapters[0].history).toEqual([]);
  const b = await launch(stored);
  await b.waitFor("敏感词: 3 处");
  await b.press("敏感词");
  await b.waitFor("晚风 × 1 · 首见第 1 行");
  expect(b.value("id:draft")).toBe(text);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("窄桌面窗口可见检查与词库入口，旧式批量词条保留原有分类并清除过期定位", async () => {
  const a = await launch(fixture(), 850, 540);
  await a.press("敏感词");
  await a.waitFor("id:sensitivePanel");
  for (const id of [
    "sensitiveManage",
    "sensitiveNext",
    "sensitiveFind",
    "writingTerms",
    "sensitiveRescan",
  ])
    expect(a.layout("id:" + id)?.clipped).toBe(false);
  await a.press("id:sensitiveNext");
  expect(context(a)).toContain("「雷管」");
  await a.paste("id:writingTerms", { text: " 晚风，晚风" });
  await a.waitFor("本章 4 处 · 3 个词");
  expect(context(a)).toBe("");
  expect(a.shows("暴力血腥")).toBe(true);
  await a.press("id:sensitiveManage");
  await a.waitFor("id:lexiconWord");
  expect(a.layout("id:lexiconAdd")?.clipped).toBe(false);
  await a.press("完成");
  expect(a.value("id:draft")).toBe(text);
  expect(a.requests().length).toBe(0);
});

test("空白章输入和词库更改都能画线，带空格的词条重开后仍按字面检查", async () => {
  const data = initial(),
    a = await launch(data);
  const body = "船名叫星 海，舱单上却写着星海。";
  await a.paste("id:draft", { text: body });
  await a.press("敏感词");
  await a.press("id:sensitiveManage");
  await a.type("id:lexiconWord", "星 海");
  await a.keyboard.press("enter");
  await a.waitFor("敏感词: 1 处");
  await a.waitFor("id:plainSensitiveMarks");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.type("id:lexiconWord", "星 海");
  await a.keyboard.press("enter");
  await a.waitFor("「星 海」已在自定义词里");
  await a.clear("id:lexiconWord");
  await a.type("id:lexiconWord", "雷管");
  await a.keyboard.press("enter");
  await a.waitFor("「雷管」已在内置词库（赌毒违禁）");
  await a.press("id:sensitiveManage");
  await a.waitFor("本章 1 处 · 1 个词");
  expect(a.value("id:writingTerms")).toBe('"星 海"');
  await a.press("完成");
  await a.waitFor("已保存");
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.books[0].chapters[0].body).toBe(body);
  expect(saved.books[0].chapters[0].rich).toBeNull();
  const b = await launch(saved);
  await b.waitFor("敏感词: 1 处");
  await b.press("敏感词");
  await b.press("id:sensitiveManage");
  await b.press("id:lexiconRemove-星 海");
  await b.waitFor("敏感词: 正常");
  await b.press("完成");
  expect(b.value("id:draft")).toBe(body);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("单行输入停顿后发现新词，清除后原地移除波浪线，连续切章不会显示前一章的结果", async () => {
  const data = initial();
  data.books[0].chapters.push({ ...chapter(2), body: "归港。" });
  const a = await launch(data);
  await a.paste("id:draft", { text: "木箱上标着雷管。" });
  expect(a.shows("敏感词: 正常")).toBe(true);
  await a.waitFor("敏感词: 1 处");
  await a.waitFor("id:plainSensitiveMarks");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.clear("id:draft");
  await a.waitFor("敏感词: 正常");
  expect(a.shows("id:plainSensitiveMarks")).toBe(false);
  await a.paste("id:draft", { text: "雷管雷管" });
  await a.press("id:chapter-1");
  await a.wait(1400);
  expect(a.shows("敏感词: 正常")).toBe(true);
  await a.press("id:chapter-0");
  await a.waitFor("敏感词: 2 处");
  expect(a.value("id:draft")).toBe("雷管雷管");
});
