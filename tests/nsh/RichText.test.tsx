import { open, expect, test } from "nsh/test";
import { initial } from "../../src/core/library";

const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  clock: {},
};
const openDraft = async (text: string, width = opts.width) => {
  const app = await open("../../App.tsx", { ...opts, width });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", text);
  return app;
};
type App = Awaited<ReturnType<typeof openDraft>>;
const saved = async (app: App) => {
  await app.waitFor("已保存");
  return JSON.parse(app.storage()["library.v1"]).books[0].chapters[0];
};
test("正文快捷排版只作用于第二处同名选区，完成后同一选区可以继续设置并重开", async () => {
  const text = "晚风\n海🌊上的晚风停了";
  const app = await openDraft(text);
  await app.press("替换");
  await app.type("id:find", "晚风");
  await app.press("下一个匹配");
  expect(app.shows("清除选择")).toBe(false);
  await app.keyboard.press("right");
  await app.keyboard.press("shift+left");
  await app.keyboard.press("shift+left");
  await app.press("粗体");
  expect(app.shows("id:formattedDraft")).toBe(true);
  expect(app.shows("id:richDraft")).toBe(false);
  expect(app.accessibility("role:button[粗体]")?.selected).toBe(true);
  expect(app.enabled("id:draft-undo")).toBe(true);
  expect(app.enabled("id:draft-redo")).toBe(false);
  expect(app.shows("完成排版")).toBe(false);
  const bold = await saved(app);
  expect(bold.rich.content[0].content[0].marks?.length || 0).toBe(0);
  expect(bold.rich.content[1].content[1].text).toBe("晚风");
  expect(bold.rich.content[1].content[1].marks[0].type).toBe("bold");
  expect(app.shows("清除选择")).toBe(true);
  await app.press("下划线");
  expect(app.shows("id:formattedDraft")).toBe(true);
  expect(app.shows("完成排版")).toBe(false);
  expect(app.accessibility("role:button[下划线]")?.selected).toBe(true);
  await app.press("id:findClose");
  await app.press("id:bubble-更多");
  await app.press("清除选择");
  expect(app.shows("粗体")).toBe(false);
  const underlined = await saved(app);
  expect(underlined.rich.content[1].content[1].marks.length).toBe(2);
  expect(underlined.body).toBe(text);
  expect(underlined.formats[0]).toEqual(bold.formatted);
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("排版");
  await next.press("完成排版");
  expect((await saved(next)).formatted).toEqual(underlined.formatted);
  expect(next.requests().length).toBe(0);
});

test("正文撤销重做跨排版保留文字和标记，撤销排版不会吞掉上一组输入", async () => {
  const app = await openDraft("月光\n\n长夜", 500);
  await app.press("排版");
  expect(app.enabled("撤销")).toBe(false);
  await app.press("全选");
  await app.press("斜体");
  await app.press("删除线");
  await app.press("完成排版");
  const styled = await saved(app);
  expect(styled.body).toBe("月光\n\n长夜");
  expect(styled.rich.content[0].content[0].marks.length).toBe(2);
  expect(styled.rich.content[2].content[0].marks.length).toBe(2);
  await app.press("id:draft-undo");
  expect((await saved(app)).formatted).toBe(null);
  expect(app.value("id:draft")).toBe(styled.body);
  await app.press("id:draft-undo");
  expect(app.value("id:draft")).toBe("");
  await app.press("id:draft-redo");
  await app.press("id:draft-redo");
  expect((await saved(app)).formatted).toEqual(styled.formatted);
  await app.press("排版");
  await app.press("全选");
  await app.press("清除格式");
  await app.press("完成排版");
  const cleared = await saved(app);
  expect(cleared.rich.content[0].content[0].marks?.length || 0).toBe(0);
  expect(cleared.rich.content[2].content[0].marks?.length || 0).toBe(0);
  expect(cleared.body).toBe(styled.body);
});

test("原生排版撤销重做保持标记，全部撤销不额外新增正文步骤", async () => {
  const app = await openDraft("北岸");
  await app.press("排版");
  await app.press("全选");
  await app.press("粗体");
  await app.press("撤销");
  expect(app.enabled("重做")).toBe(true);
  expect(app.enabled("撤销")).toBe(false);
  await app.press("重做");
  expect(app.accessibility("role:button[粗体]")?.selected).toBe(true);
  await app.press("撤销");
  await app.press("完成排版");
  expect((await saved(app)).formatted).toBe(null);
  await app.press("id:draft-undo");
  expect(app.value("id:draft")).toBe("");
});

test("导入富文本和正文不一致时拒绝回写，原文与原始格式保留", async () => {
  const data = initial();
  const c = data.books[0].chapters[0];
  c.body = "这段不能被截断";
  c.rich = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "这段" }] }],
  };
  c.formatted = { doc: c.rich, body: c.body };
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("排版");
  await app.press("返回正文");
  expect(app.value("id:draft")).toBe(c.body);
  expect((await saved(app)).formatted).toEqual(c.formatted);
});
test("原生排版输入、撤销、重做、光标换行和切章互不串稿", async () => {
  const a = await openDraft("前后");
  await a.press("排版");
  await a.press("粗体");
  await a.type("id:richDraft", "晴天");
  expect((await saved(a)).rich.content[0].content[0].marks[0].type).toBe(
    "bold",
  );
  await a.press("撤销");
  const undone = await saved(a);
  expect(undone.body).toBe("前后");
  expect(undone.formatted).toBe(null);
  await a.press("重做");
  expect((await saved(a)).body).toBe("晴天前后");
  await a.keyboard.press("enter");
  await a.type("id:richDraft", "晚风");
  await a.press("新建章节");
  await a.type("id:draft", "南山");
  const first = await saved(a);
  expect(first.body).toBe("晴天\n晚风前后");
  expect(first.rich.content[1].content[0].marks[0].type).toBe("bold");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters[1].body).toBe(
    "南山",
  );
  await a.press("id:chapter-0");
  await a.press("完成排版");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe("前后");
});
test("编号与下划线从排版回到正文，逐字换行并重开，多行样式不丢失", async () => {
  const a = await openDraft("渔歌\n潮声");
  await a.press("排版");
  await a.press("全选");
  await a.press("编号");
  await a.press("下划线");
  await a.press("完成排版");
  await a.wait(90);
  expect(a.shows("id:writingPositionHint")).toBe(false);
  await a.press("id:bubble-更多");
  await a.press("清除选择");
  await a.type("id:draft", "\n舟");
  const c = await saved(a);
  expect(c.rich.content[0].content.length).toBe(3);
  expect(c.rich.content[0].content[2].content[0].content[0].marks[0].type).toBe(
    "underline",
  );
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("排版");
  expect(b.accessibility("role:button[编号]")?.selected).toBe(true);
  await b.press("完成排版");
  expect((await saved(b)).formatted).toEqual(c.formatted);
});
test("排版悬浮润色按钮回传真实选区，仅在预览填入原文", async () => {
  const a = await openDraft("昨天晚风");
  await a.press("工具");
  await a.press("关闭快捷润色");
  await a.press("开启快捷润色");
  await a.press("工具");
  await a.press("替换");
  await a.type("id:find", "晚风");
  await a.press("下一个匹配");
  expect(a.shows("清除选择")).toBe(false);
  await a.keyboard.press("right");
  await a.keyboard.press("shift+left");
  await a.keyboard.press("shift+left");
  await a.press("粗体");
  await a.press("润色选区 · 先预览");
  expect(a.value("id:modelDraft")).toBe("晚风");
  expect(a.value("id:draft")).toBe("昨天晚风");
  expect(a.requests().length).toBe(0);
});
test("连续叠加两个标记，撤销一次仅移除最后一个", async () => {
  const a = await openDraft("雨天");
  await a.press("排版");
  await a.press("全选");
  await a.press("粗体");
  await a.press("斜体");
  await a.press("撤销");
  expect((await saved(a)).rich.content[0].content[0].marks).toEqual([
    { type: "bold" },
  ]);
  expect(a.enabled("撤销")).toBe(true);
  expect(a.enabled("重做")).toBe(true);
});
test("排版内 Shift+Enter 后回普通正文输入，不丢段内软换行与加粗", async () => {
  const a = await openDraft("潮声");
  await a.press("排版");
  await a.press("粗体");
  await a.type("id:richDraft", "渔歌");
  await a.keyboard.press("shift+enter");
  await a.type("id:richDraft", "舟");
  await a.press("完成排版");
  await a.wait(90);
  expect(a.shows("id:writingPositionHint")).toBe(false);
  await a.type("id:draft", "。");
  const c = await saved(a);
  expect(c.body).toBe("渔歌\n舟潮声。");
  expect(c.rich.content.length).toBe(1);
  expect(c.rich.content[0].content[1].type).toBe("hardBreak");
  expect(c.rich.content[0].content[2].marks[0].type).toBe("bold");
  await a.press("排版");
  await a.press("完成排版");
  expect((await saved(a)).rich).toEqual(c.rich);
});
test("正文键盘快捷键携选区排版，完成后撤销重做，其他输入框不误触", async () => {
  const a = await openDraft("月色");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+b");
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect(a.shows("完成排版")).toBe(false);
  const bold = await saved(a);
  expect(bold.rich.content[0].content[0].marks[0].type).toBe("bold");
  await a.keyboard.press("mod+z");
  expect((await saved(a)).formatted).toBe(null);
  await a.keyboard.press("mod+shift+z");
  expect((await saved(a)).formatted).toEqual(bold.formatted);
  await a.press("替换");
  await a.type("id:find", "色");
  await a.keyboard.press("mod+i");
  expect(a.shows("id:richDraft")).toBe(false);
  expect(a.value("id:draft")).toBe("月色");
});
