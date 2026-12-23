import { open, expect, test } from "nsh/test";
import { chapter, initial, type DocumentNode } from "../../src/core/library";

const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  clock: {},
};
function styled(text: string, n = 1) {
  const c = chapter(n);
  c.body = text;
  const doc: DocumentNode = {
    type: "doc",
    content: text.split("\n").map((line) => ({
      type: "paragraph",
      content: line
        ? [{ type: "text", text: line, marks: [{ type: "bold" }] }]
        : [],
    })),
  };
  c.rich = doc;
  c.formatted = { doc, body: c.body };
  return c;
}
async function launch(chapters: ReturnType<typeof chapter>[]) {
  const data = initial();
  data.books[0].chapters = chapters;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
const saved = async (a: App, index = 0) => {
  await a.waitFor("已保存");
  return JSON.parse(a.storage()["library.v1"]).books[0].chapters[index];
};
test("重开原稿直接显示富文本，两章连续编辑与切换，按组撤回重做不会串稿", async () => {
  const a = await launch([styled("山中"), styled("江上", 2)]);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.value("id:draft")).toBe("山中");
  await a.type("id:draft", "风");
  await a.wait(720);
  await a.type("id:draft", "起");
  expect((await saved(a)).body).toBe("山中风起");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("山中风");
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe("山中风起");
  await a.press("id:chapter-1");
  expect(a.value("id:draft")).toBe("江上");
  expect(a.enabled("id:draft-undo")).toBe(false);
  await a.type("id:draft", "月");
  await a.press("id:chapter-0");
  expect(a.value("id:draft")).toBe("山中风起");
  const first = await saved(a),
    second = await saved(a, 1);
  expect(first.rich.content[0].content[0].marks[0].type).toBe("bold");
  expect(second.body).toBe("江上月");
  expect(second.rich.content[0].content[0].marks[0].type).toBe("bold");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("山中风");
  await a.press("id:chapter-1");
  expect(a.value("id:draft")).toBe("江上月");
  await a.press("id:chapter-0");
  await a.press("id:draft-redo");
  expect((await saved(a)).formatted).toEqual(first.formatted);
  const reopen = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await reopen.waitFor("已保存");
  await reopen.press("继续写作");
  expect(reopen.shows("id:formattedDraft")).toBe(true);
  expect((await saved(reopen)).formatted).toEqual(first.formatted);
  expect(reopen.requests().length).toBe(0);
});

test("富文本 IME 组合不落盘，按键与粘贴分账，首行缩进只影响显示且光标特效随设置", async () => {
  const a = await launch([styled("风")]);
  a.clock!.pause();
  await a.compose("id:draft", "hai");
  await a.clock!.runFor(400);
  expect(a.enabled("id:draft-undo")).toBe(false);
  expect(a.shows("id:typing-ripple")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].body).toBe(
    "风",
  );
  await a.compose("id:draft", "");
  await a.type("id:draft", "海");
  await a.clock!.runFor(64);
  const indented = a.layout("id:typing-ripple")!;
  expect(indented.x + 80 - a.layout("id:draft")!.x >= 32).toBe(true);
  await a.clock!.runFor(1100);
  a.clock!.resume();
  await a.press("字体");
  await a.press("首行缩进");
  await a.press("排版稿段间自动空1行");
  await a.press("完成");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("风");
  a.clock!.pause();
  await a.type("id:draft", "海");
  await a.clock!.runFor(64);
  const unindented = a.layout("id:typing-ripple")!;
  expect(Math.abs(indented.x - unindented.x - 32) < 1).toBe(true);
  await a.clock!.runFor(1100);
  await a.paste("id:draft", { text: "归舟" });
  await a.clock!.runFor(64);
  expect(a.shows("id:typing-ripple")).toBe(false);
  expect(a.audio().filter((e) => e.command === "play").length).toBe(2);
  a.clock!.resume();
  const c = await saved(a);
  expect(c.body).toBe("风海归舟");
  expect(Object.values(c.pasteDays)).toEqual([2]);
  expect(Object.values(c.keyDays)).toEqual([2]);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.paragraphGap).toBe(
    false,
  );
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+c");
  expect(a.clipboard()).toBe(c.body);
});

test("富文本直接查找后叠加样式和替换，含 emoji 的选区不会错位，外部替换后读取最新稿件", async () => {
  const a = await launch([styled("星🌌河\n河畔")]);
  await a.press("替换");
  await a.type("id:find", "河");
  await a.press("下一个匹配");
  expect(a.shows("清除选择")).toBe(false);
  await a.keyboard.press("right");
  await a.keyboard.press("shift+left");
  await a.press("下划线");
  expect(a.shows("id:richDraft")).toBe(false);
  const changed = await saved(a);
  expect(changed.rich.content[1].content[0].text).toBe("河");
  expect(changed.rich.content[1].content[0].marks.length).toBe(2);
  expect(changed.rich.content[0].content[0].marks.length).toBe(1);
  await a.type("id:draft", "岸");
  expect((await saved(a)).body).toBe("星🌌河\n岸畔");
  await a.type("id:replacement", "辰");
  await a.press("本章替换");
  expect(a.value("id:draft")).toBe("星🌌辰\n岸畔");
  expect(a.enabled("id:draft-undo")).toBe(true);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("星🌌河\n岸畔");
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe("星🌌辰\n岸畔");
  await a.press("字体");
  await a.press("纯文本输入");
  await a.press("完成");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.type("id:draft", "。");
  const plain = await saved(a);
  expect(plain.rich.content[0].content[0].marks[0].type).toBe("bold");
  await a.press("字体");
  await a.press("纯文本输入");
  await a.press("完成");
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.value("id:draft")).toBe(plain.body);
});

test("一键排版保留标记与旧版，合并多项清洗为一个可撤销操作", async () => {
  const c = styled("　江 水 ！\n\n  English    text");
  const a = await launch([c]);
  await a.press("排版");
  expect(a.value("id:richDraft")).toBe(c.body);
  await a.press("一键排版");
  const clean = await saved(a);
  expect(clean.body).toBe("江水！\nEnglish text");
  expect(clean.formats[0]).toEqual(c.formatted);
  expect(clean.rich.content[1].content[0].marks[0].type).toBe("bold");
  await a.press("撤销");
  expect((await saved(a)).formatted).toEqual(c.formatted);
  expect(a.enabled("撤销")).toBe(false);
  await a.press("重做");
  await a.press("完成排版");
  expect(a.value("id:draft")).toBe(clean.body);
  await a.press("id:draft-undo");
  expect((await saved(a)).formatted).toEqual(c.formatted);
});

test("原稿存在不支持的属性时，自动退回纯文本，不允许排版覆盖原文", async () => {
  const c = styled("海风");
  c.rich!.content![0].attrs = { foreignStyle: "keep" };
  const a = await launch([c]);
  expect(a.shows("id:formattedDraft")).toBe(false);
  expect(a.value("id:draft")).toBe("海风");
  await a.press("排版");
  await a.press("返回正文");
  expect((await saved(a)).formatted).toEqual(c.formatted);
  await a.type("id:draft", "又起");
  expect(a.value("id:draft")).toBe("海风又起");
  expect((await saved(a)).rich.content[0].attrs.foreignStyle).toBe("keep");
});

test("普通选区第一次加粗原位生效，撤销跨回纯文字再逐步重做，查找框不接管正文按键", async () => {
  const c = chapter(1);
  const a = await launch([c]);
  await a.type("id:draft", "河畔");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+b");
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.shows("完成排版")).toBe(false);
  await a.keyboard.press("mod+i");
  const both = await saved(a);
  expect(both.rich.content[0].content[0].marks.length).toBe(2);
  await a.keyboard.press("mod+z");
  expect((await saved(a)).rich.content[0].content[0].marks).toEqual([
    { type: "bold" },
  ]);
  await a.keyboard.press("mod+z");
  expect((await saved(a)).formatted).toBe(null);
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("");
  await a.keyboard.press("mod+shift+z");
  expect(a.value("id:draft")).toBe("河畔");
  await a.keyboard.press("mod+shift+z");
  expect((await saved(a)).rich.content[0].content[0].marks).toEqual([
    { type: "bold" },
  ]);
  await a.keyboard.press("mod+shift+z");
  expect((await saved(a)).formatted).toEqual(both.formatted);
  await a.press("id:draft-undo");
  await a.press("id:draft-undo");
  expect((await saved(a)).formatted).toBe(null);
  await a.press("替换");
  await a.type("id:find", "河畔");
  await a.keyboard.press("mod+b");
  expect((await saved(a)).formatted).toBe(null);
  await a.press("id:findClose");
  expect(a.shows("id:formattedDraft")).toBe(false);
  expect((await saved(a)).body).toBe("河畔");
});

test("无标记章节排版后沿用段间自动空行，重开不追加分隔符", async () => {
  const c = chapter(1);
  c.body = " 秋 风\n\n 过 境";
  const a = await launch([c]);
  await a.press("排版");
  await a.press("一键排版");
  await a.press("完成排版");
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.value("id:draft")).toBe("秋风\n过境");
  await saved(a);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  expect(b.shows("id:formattedDraft")).toBe(true);
  expect(b.value("id:draft")).toBe("秋风\n过境");
});

test("打字机显式选择纯文本输入后沿用普通输入和快捷排版，返回正文不影响原标记和分组撤回", async () => {
  const data = initial();
  const c = styled("岸上");
  data.books[0].chapters = [c];
  data.preferences.typewriter = 50;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("字体");
  await a.press("纯文本输入");
  await a.press("完成");
  expect(a.shows("id:typewriter")).toBe(true);
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.type("id:draft", "清风");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+u");
  expect(a.shows("id:richDraft")).toBe(true);
  await a.press("完成排版");
  expect(a.shows("id:typewriter")).toBe(true);
  expect((await saved(a)).rich.content[0].content[0].marks.length).toBe(2);
  await a.press("id:draft-undo");
  expect((await saved(a)).rich.content[0].content[0].marks.length).toBe(1);
  await a.press("id:draft-undo");
  expect((await saved(a)).formatted).toEqual(c.formatted);
});

test("章中首次回车后直接接着打字，跨编辑器撤销重做并保留纯文本", async () => {
  const a = await launch([{ ...chapter(1), body: "🌊潮声", bookmark: 3 }]);
  await a.press("回到本章标记");
  await a.keyboard.press("enter");
  await a.waitFor("id:formattedDraft");
  expect(a.value("id:draft")).toBe("🌊潮\n声");
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe("🌊潮\nx声");
  const fresh = await saved(a);
  expect(fresh.formatted).toBe(null);
  expect(fresh.rich).toBe(null);
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("🌊潮\n声");
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("🌊潮声");
  await a.keyboard.press("mod+shift+z");
  await a.keyboard.press("mod+shift+z");
  expect((await saved(a)).body).toBe("🌊潮\nx声");
});

test("空章一口气输入多段不丢字，中文组词期间不换编辑器或写入临时拼音", async () => {
  const a = await launch([chapter(1)]);
  await a.compose("id:draft", "yun");
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.compose("id:draft", "");
  await a.type("id:draft", "云\n雾\n海风");
  await a.waitFor("id:formattedDraft");
  await a.keyboard.press("x");
  expect((await saved(a)).body).toBe("云\n雾\n海风x");
  await a.compose("id:draft", "chao");
  await a.wait(800);
  expect((await saved(a)).body).toBe("云\n雾\n海风x");
  await a.compose("id:draft", "");
});
test("光标处先切换粗体再输入，既不修改原字也不把粗体带入下一章", async () => {
  const a = await launch([chapter(1), chapter(2)]);
  await a.type("id:draft", "春风");
  await a.wait(80);
  await a.keyboard.press("mod+b");
  await a.wait(150);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.shows("完成排版")).toBe(false);
  expect((await saved(a)).formatted).toBe(null);
  await a.keyboard.press("x");
  await a.keyboard.press("mod+b");
  await a.keyboard.press("y");
  const c = await saved(a);
  expect(c.body).toBe("春风xy");
  expect(
    c.rich.content[0].content.map(
      (n: { text: string; marks?: { type: string }[] }) => [
        n.text,
        n.marks?.map((m) => m.type) ?? [],
      ],
    ),
  ).toEqual([
    ["春风", []],
    ["x", ["bold"]],
    ["y", []],
  ]);
  await a.press("id:chapter-1");
  await a.type("id:draft", "新章");
  expect((await saved(a, 1)).formatted).toBe(null);
  await a.press("id:chapter-0");
  await a.waitFor("id:formattedDraft");
  expect(a.value("id:draft")).toBe("春风xy");
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.waitFor("id:formattedDraft");
  expect((await saved(b)).rich).toEqual(c.rich);
});
test("光标处先切换斜体，空章不创建伪版本，插入位置按本章标记恢复", async () => {
  const a = await launch([
    chapter(1),
    { ...chapter(2), body: "春风", bookmark: 1 },
  ]);
  await a.type("id:draft", "");
  await a.keyboard.press("mod+i");
  await a.waitFor("id:formattedDraft");
  const empty = await saved(a);
  expect(empty.body).toBe("");
  expect(empty.formatted).toBe(null);
  expect(empty.history.length).toBe(0);
  await a.keyboard.press("x");
  const first = await saved(a);
  expect(first.rich.content[0].content[0].marks[0].type).toBe("italic");
  await a.press("id:chapter-1");
  await a.press("回到本章标记");
  await a.keyboard.press("mod+b");
  await a.wait(100);
  await a.keyboard.press("y");
  await a.keyboard.press("mod+b");
  await a.keyboard.press("z");
  const second = await saved(a, 1);
  expect(second.body).toBe("春yz风");
  expect(second.rich.content[0].content[1].text).toBe("y");
  expect(second.rich.content[0].content[1].marks).toEqual([{ type: "bold" }]);
  expect(second.rich.content[0].content[2].text).toBe("z风");
});
test("光标处先开关两次不产生格式或版本，连续样式按输入片段保存", async () => {
  const a = await launch([{ ...chapter(1), body: "渡口" }]);
  await a.type("id:draft", "");
  await a.keyboard.press("mod+b");
  await a.waitFor("id:formattedDraft");
  await a.keyboard.press("mod+b");
  await a.keyboard.press("x");
  const plain = await saved(a);
  expect(plain.body).toBe("渡口x");
  expect(plain.rich).toBe(null);
  expect(plain.history).toEqual([]);
  await a.keyboard.press("mod+u");
  await a.keyboard.press("mod+i");
  await a.keyboard.press("y");
  await a.keyboard.press("mod+i");
  await a.keyboard.press("z");
  const c = await saved(a);
  expect(c.body).toBe("渡口xyz");
  const runs = c.rich.content[0].content;
  expect(runs[0].text).toBe("渡口x");
  expect(runs[1].text).toBe("y");
  expect(runs[1].marks.map((m: { type: string }) => m.type).sort()).toEqual([
    "italic",
    "underline",
  ]);
  expect(runs[2].text).toBe("z");
  expect(runs[2].marks).toEqual([{ type: "underline" }]);
});
test("光标处先开启样式未打字就切章，返回原章不遗留待用样式", async () => {
  const a = await launch([chapter(1), chapter(2)]);
  await a.type("id:draft", "潮声");
  await a.keyboard.press("mod+b");
  await a.waitFor("id:formattedDraft");
  await a.press("id:chapter-1");
  await a.type("id:draft", "江面");
  await a.press("id:chapter-0");
  await a.wait(80);
  expect(a.shows("id:formattedDraft")).toBe(false);
  await a.type("id:draft", "依旧");
  expect((await saved(a)).body).toBe("潮声依旧");
  expect((await saved(a)).rich).toBe(null);
  expect((await saved(a, 1)).rich).toBe(null);
});
test("光标处先打开删除线，切换粗体只作用后续字符，撤销后恢复原稿", async () => {
  const a = await launch([chapter(1)]);
  await a.type("id:draft", "原文");
  await a.keyboard.press("mod+shift+s");
  await a.keyboard.press("x");
  await a.wait(720);
  await a.keyboard.press("mod+b");
  await a.keyboard.press("y");
  const c = await saved(a);
  expect(c.body).toBe("原文xy");
  expect(c.rich.content[0].content[1].marks).toEqual([{ type: "strike" }]);
  expect(
    c.rich.content[0].content[2].marks
      .map((m: { type: string }) => m.type)
      .sort(),
  ).toEqual(["bold", "strike"]);
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("原文x");
  await a.keyboard.press("mod+z");
  expect(a.value("id:draft")).toBe("原文");
  expect((await saved(a)).rich).toBe(null);
});
