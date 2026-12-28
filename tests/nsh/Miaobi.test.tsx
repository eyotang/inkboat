import { chatModels } from "../chatModels";
import { chatBook } from "../chatBook";
import { test, expect, open } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";
async function desk(
  remote = false,
  delay = 250,
  extra: Record<string, string> = {},
) {
  const data = initial(),
    b = data.books[0];
  b.chapters[0].body = "江南的一场雨";
  b.chapters.push({ ...chapter(2), body: "未选中的隔离正文" });
  b.cards.push(
    { kind: "角色", title: "陆沉", content: "掌灯人", removed: false },
    { kind: "角色", title: "少年", content: "隔离档案", removed: false },
  );
  data.books.push({ ...book(2), name: "别的作品", localBookId: 2 });
  data.lastBookId = 2;
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1440,
    height: 900,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.scene.chat": "obsolete",
      ...extra,
      "model.local.remembered": remote ? "[远程:deepseek] fixture" : "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"response":"雾","done":false}\n',
        parts: [
          {
            body: '{"response":"散了","done":true,"eval_count":3}\n',
            delay,
          },
        ],
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-妙笔");
  await a.waitFor("id:miaobiInput");
  return a;
}
test("妙笔按会话保存问答，只发送选择的章节和关联角色，重开可单独管理会话和消息", async () => {
  const a = await desk();
  await a.press("关联章节");
  await a.press("id:miaobiChapterPicker >> 第1章");
  await a.press("关联章节");
  await a.press("id:miaobiAdvisor");
  await a.press("人物顾问");
  await a.type("id:miaobiInput", "陆沉为何留下");
  expect(a.requests().length).toBe(0);
  await a.keyboard.press("mod+enter");
  await a.waitFor("雾散了");
  expect(a.value("id:draft")).toBe("江南的一场雨");
  const sent = a.requests()[0].body!;
  expect(sent.includes("掌灯人") && sent.includes("江南的一场雨")).toBe(true);
  expect(/隔离档案|未选中的隔离正文|延续片段的文风/.test(sent)).toBe(false);
  await a.press("历史对话");
  await a.press("重命名对话");
  await a.type("id:miaobiName", " · 待解");
  await a.keyboard.press("enter");
  await a.press("新建");
  await a.waitFor("id:miaobiHint-0");
  await a.press("id:miaobiHint-0");
  expect(a.value("id:miaobiInput")).toBe("你好");
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  await a.wait(460);
  const storage = a.storage(),
    books = JSON.parse(storage["library.v1"]).books;
  expect(books[0].miaobi.length).toBe(2);
  expect(books[1].miaobi).toBe(undefined);
  expect(books[0].miaobi[1].messages[0].content).toBe("陆沉为何留下");
  const next = await open("../../App.tsx", {
    platform: "macos",
    width: 1440,
    height: 900,
    storage,
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("共 2 个对话");
  await next.type("id:miaobiInput", "给最新对话的草稿");
  await next.press("历史对话");
  await next.press("id:miaobiHistory-1 >> 重命名对话");
  await next.type("id:miaobiName", "稿");
  await next.keyboard.press("enter");
  await next.keyboard.press("escape");
  await next.waitFor("id:miaobiInsert-1");
  expect(next.value("id:miaobiInput")).toBe("给最新对话的草稿");
  expect(next.shows("陆沉为何留下")).toBe(false);
  await next.press("历史对话");
  await next.press("陆沉为何留下 · 待解稿");
  await next.waitFor("雾散了");
  expect(next.value("id:miaobiInput")).toBe("给最新对话的草稿");
  await next.press("id:miaobiInsert-1");
  await next.waitFor("已插入正文");
  expect(next.value("id:draft")!.includes("雾散了")).toBe(true);
  await next.press("删除当前对话");
  await next.press("确认删除");
  await next.waitFor("共 1 个对话");
  expect(next.requests().length).toBe(0);
});
test("妙笔临时模型、选区引用、侧栏展开及取消远端授权都不改原稿", async () => {
  const a = await desk(true);
  await a.type("id:draft", "旧信");
  await a.keyboard.press("mod+a");
  await a.press("引用选区");
  await a.press("展开妙笔");
  await a.waitFor("第1章 · 第1段");
  await a.type("id:miaobiInput", "找出伏笔");
  await a.press("id:miaobiSend");
  await a.waitFor("取消请求");
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  await a.press("缩小妙笔");
  await a.wait(460);
  expect(a.value("id:miaobiInput")).toBe("找出伏笔");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].miaobi?.length ?? 0,
  ).toBe(0);
  expect(a.value("id:draft")).toBe("江南的一场雨旧信");
  expect(a.requests().length).toBe(0);
});
test("妙笔不自动带入整章，停止后迟到的内容不会写入新对话", async () => {
  const a = await desk(false, 750);
  await a.type("id:miaobiInput", "你好");
  await a.press("id:miaobiSend");
  await a.waitUntil(() => a.requests().length === 1);
  expect(a.requests()[0].body!.includes("江南的一场雨")).toBe(false);
  await a.waitFor("雾");
  await a.press("停止生成");
  await a.press("历史对话");
  await a.press("新建");
  await a.wait(850);
  expect(a.shows("雾散了")).toBe(false);
  const rows = JSON.parse(a.storage()["library.v1"]).books[0].miaobi;
  expect(rows.length).toBe(1);
  expect(rows[0].messages.map((m: { content: string }) => m.content)).toEqual([
    "你好",
    "雾",
  ]);
});
test("正文 ⌘L 引用选区或整章，正文回车不会代发，修改原文后拒发过期引用", async () => {
  const a = await desk();
  await a.press("id:writingPanelClose");
  await a.type("id:draft", "日出");
  await a.press("替换");
  await a.type("id:find", "日出");
  await a.press("下一个匹配");
  expect(a.shows("清除选择")).toBe(false);
  await a.keyboard.press("right");
  await a.keyboard.press("shift+left");
  await a.keyboard.press("shift+left");
  await a.waitFor("添加至对话");
  await a.keyboard.press("mod+l");
  await a.waitFor("第1章 · 第1段");
  await a.type("id:miaobiInput", "这里怎样");
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  const selected = a.requests()[0].body!;
  expect(selected.includes("日出") && !selected.includes("江南")).toBe(true);
  await a.type("id:miaobiInput", "另一问");
  await a.type("id:draft", "。");
  await a.keyboard.press("mod+enter");
  await a.keyboard.press("mod+l");
  await a.waitFor("第1章 · 全文");
  expect(a.requests().length).toBe(1);
  expect(a.value("id:miaobiInput")).toBe("另一问");
  await a.type("id:draft", "改");
  await a.press("id:miaobiSend");
  await a.waitFor("引用正文已变化，请重新选择");
  expect(a.requests().length).toBe(1);
  await a.type("id:draft", "完");
  await a.keyboard.press("mod+l");
  await a.press("id:miaobiSend");
  await a.waitUntil(() => a.requests().length === 2);
  const full = a.requests()[1].body!;
  expect(
    full.includes("江南") &&
      full.includes("改完") &&
      !full.includes("未选中的隔离正文"),
  ).toBe(true);
});
test("重新生成追加一问一答，保留草稿并隔离留给下一问的正文", async () => {
  const a = await desk();
  await a.type("id:miaobiInput", "第一问");
  await a.keyboard.press("mod+enter");
  await a.waitFor("雾散了");
  await a.type("id:miaobiInput", "这是下一问");
  await a.type("id:draft", "新增");
  await a.keyboard.press("mod+l");
  await a.press("重新生成");
  await a.waitFor("id:miaobiInsert-3");
  await a.wait(470);
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("江南")).toBe(false);
  expect(a.value("id:miaobiInput")).toBe("这是下一问");
  await a.waitFor("第1章 · 全文");
  const msgs = JSON.parse(a.storage()["library.v1"]).books[0].miaobi[0]
    .messages;
  expect(msgs.map((m: { content: string }) => m.content).join("/")).toBe(
    "第一问/雾散了/第一问/雾散了",
  );
  expect(new Set(msgs.map((m: { id: number }) => m.id)).size).toBe(4);
});
test("普通写作选区可加入灵感，正文不变", async () => {
  const a = await desk();
  await a.type("id:draft", "。");
  await a.keyboard.press("mod+a");
  await a.press("id:bubble-更多");
  await a.press("加入灵感");
  await a.waitFor("id:note-0");
  await a.wait(480);
  const stored = JSON.parse(a.storage()["library.v1"]);
  expect(stored.inspirations.length).toBe(0);
  expect(stored.books[0].cards.at(-1).content).toBe("#正文片段 江南的一场雨。");
  expect(stored.books[0].cards.at(-1).tag).toBe("正文片段");
  expect(a.value("id:draft")).toBe("江南的一场雨。");
  expect(a.requests().length).toBe(0);
});
test("妙笔跨章保留多份选区，逐条清除和字数只统计保留的内容", async () => {
  const a = await desk();
  await a.type("id:draft", "。");
  await a.keyboard.press("mod+a");
  await a.press("id:bubble-AI润色");
  await a.press("添加至对话");
  await a.press("id:chapter-1");
  await a.type("id:draft", "！");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+l");
  await a.waitFor("id:miaobiDrop-1");
  await a.press("id:miaobiDrop-0");
  await a.type("id:miaobiInput", "提问");
  await a.waitFor("共 11 字");
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  const sent = a.requests()[0].body!;
  expect(sent.includes("未选中的隔离正文") && !sent.includes("江南")).toBe(
    true,
  );
});
test("正文引用标记跨段范围，重复添加后逐份移除，展开妙笔仍可写作且不保存临时宽度", async () => {
  const a = await desk();
  await a.press("收起妙笔");
  await a.type("id:draft", "。\n月色很淡。");
  await a.wait(250);
  await a.type("id:draft", "");
  await a.keyboard.press("mod+up");
  for (let i = 0; i < 10; i++) await a.keyboard.press("shift+right");
  await a.keyboard.press("mod+l");
  await a.waitFor("第1章 · 1-2段");
  await a.waitFor("共 10 字");
  expect(a.layout("id:miaobiPanel")!.width).toBe(384);
  await a.keyboard.press("mod+l");
  await a.waitFor("共 20 字");
  await a.press("id:miaobiDrop-0");
  await a.waitFor("共 10 字");
  await a.type("id:miaobiInput", "线索");
  await a.keyboard.press("mod+shift+l");
  expect(a.shows("id:wordLibraryPicker")).toBe(false);
  await a.press("展开妙笔");
  expect(a.layout("id:miaobiPanel")!.width).toBe(544);
  expect(a.value("id:miaobiInput")).toBe("线索");
  await a.wait(470);
  expect(
    JSON.parse(a.storage()["library.v1"]).preferences.rightPanelWidth,
  ).toBe(384);
  await a.press("缩小妙笔");
  expect(a.layout("id:miaobiPanel")!.width).toBe(384);
  expect(a.requests().length).toBe(0);
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  const sent = a.requests()[0].body!;
  expect(sent.includes("【引用选区：第1章 · 1-2段】")).toBe(true);
  expect(sent.includes("色很淡")).toBe(false);
  await a.wait(480);
  const msg = JSON.parse(a.storage()["library.v1"]).books[0].miaobi[0]
    .messages[0];
  expect(msg.sources.map((r: { label: string }) => r.label)).toEqual([
    "第1章 · 1-2段",
  ]);
});
test("生成中从历史新建，已返回的半句只归原会话，迟到结果不能污染下一条", async () => {
  const a = await desk(false, 1100);
  await a.type("id:miaobiInput", "谁先开口？");
  await a.press("id:miaobiSend");
  await a.waitFor("雾");
  await a.press("历史对话");
  await a.press("id:miaobiNew");
  await a.waitFor("新对话");
  await a.type("id:miaobiInput", "再等等");
  await a.wait(1220);
  expect(a.requests().length).toBe(1);
  expect(a.shows("雾散了")).toBe(false);
  expect(a.shows("id:miaobiMessage-0")).toBe(false);
  await a.press("历史对话");
  await a.press("id:miaobiPick-0");
  await a.waitFor("雾");
  expect(a.value("id:miaobiInput")).toBe("再等等");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].miaobi[0].messages.map(
      (m: { content: string }) => m.content,
    ),
  ).toEqual(["谁先开口？", "雾"]);
});
test("会话改名、删除及切换保留未发问题与选区，重开按最近更新排序", async () => {
  const data = chatBook(),
    raw = JSON.stringify(data);
  const opts = {
    platform: "macos" as const,
    width: 1512,
    height: 875,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  };
  const a = await open("../../App.tsx", opts);
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-妙笔");
  await a.waitFor("谁写下了灯塔值班记录？");
  await a.type("id:draft", "");
  await a.keyboard.press("mod+up");
  await a.keyboard.press("shift+right");
  await a.keyboard.press("mod+l");
  await a.type("id:miaobiInput", "谁？");
  await a.waitFor("共 3 字");
  await a.press("历史对话");
  await a.press("id:miaobiHistory-1 >> 重命名对话");
  await a.clear("id:miaobiName");
  await a.keyboard.press("enter");
  await a.waitFor("标题不能为空");
  await a.type("id:miaobiName", "  值班是谁  ");
  await a.keyboard.press("enter");
  await a.waitFor("id:miaobiHistory-1 >> 值班是谁");
  await a.press("id:miaobiPick-1");
  await a.waitFor("渡船何时靠岸？");
  await a.waitFor("共 3 字");
  await a.press("id:miaobiDelete-1");
  await a.keyboard.press("escape");
  expect(a.shows("id:miaobiMessage-1")).toBe(true);
  await a.press("id:miaobiDelete-1");
  await a.press("确认删除");
  expect(a.shows("id:miaobiMessage-1")).toBe(false);
  await a.press("历史对话");
  await a.press("id:miaobiHistory-0 >> 删除对话");
  await a.press("确认删除");
  await a.waitFor("共 3 个对话");
  await a.waitFor("渡船何时靠岸？");
  await a.press("历史对话");
  await a.press("id:miaobiNew");
  await a.waitFor("新对话");
  await a.waitFor("共 3 字");
  expect(a.value("id:miaobiInput")).toBe("谁？");
  await a.wait(550);
  const storage = a.storage();
  const next = await open("../../App.tsx", { ...opts, storage });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("值班是谁");
  await next.waitFor("渡船何时靠岸？");
  expect(next.shows("id:miaobiMessage-1")).toBe(false);
  await next.waitFor("共 0 字");
  await next.press("删除当前对话");
  await next.press("确认删除");
  await next.waitFor("新对话");
  await next.waitFor("共 2 个对话");
  expect(next.shows("id:miaobiMessage-0")).toBe(false);
  expect(next.requests().length + a.requests().length).toBe(0);
});
test("历史浮层跟随窗口和按钮，滚轮能切换到末项，Esc 和外部点按可退出", async () => {
  const raw = JSON.stringify(chatBook());
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-妙笔");
  await a.press("历史对话");
  await a.waitFor("id:miaobiHistoryList");
  for (const width of [1512, 1330]) {
    await a.setViewport(width, 808);
    await a.wait(130);
    const anchor = a.layout("id:miaobiHistoryAnchor")!,
      menu = a.layout("id:miaobiHistory")!;
    expect(Math.abs(anchor.x + anchor.width - menu.x - menu.width) <= 0.5).toBe(
      true,
    );
    expect(menu.width).toBe(280);
    expect(menu.height).toBe(226);
  }
  await a.wheel("id:miaobiHistoryList", { y: 90 });
  await a.wait(180);
  await a.press("id:miaobiPick-3");
  await a.waitFor("谁留下了外套？");
  await a.press("历史对话");
  await a.keyboard.press("escape");
  expect(a.shows("id:miaobiHistory")).toBe(false);
  await a.press("历史对话");
  await a.press("展开妙笔");
  expect(a.shows("id:miaobiHistory")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("关联章节排除已选项，搜索保留且不区分大小写，移除可重选，空章按提示计入请求", async () => {
  const lib = initial(),
    book = lib.books[0];
  book.chapters[0].title = "Chapter A";
  book.chapters[0].body = "灯塔";
  book.chapters.push(
    { ...chapter(2), title: "空白章", body: "" },
    { ...chapter(3), title: "Chapter B", body: "未引用" },
  );
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.remembered": "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"response":"收到了","done":true}\n',
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-妙笔");
  await a.press("关联章节");
  await a.waitFor("id:miaobiChapterPicker");
  await a.type("id:miaobiSearch", "  CHAPTER a ");
  await a.press("id:miaobiChapter-0");
  await a.waitFor("暂无可引用章节");
  await a.waitFor("共 2 字");
  await a.keyboard.press("escape");
  expect(a.shows("id:miaobiChapterPicker")).toBe(false);
  await a.press("关联章节");
  expect(a.value("id:miaobiSearch")).toBe("  CHAPTER a ");
  await a.press("清空章节搜索");
  await a.press("id:miaobiChapter-0");
  await a.waitFor("共 11 字");
  await a.keyboard.press("escape");
  await a.press("id:miaobiDrop-0");
  await a.press("关联章节");
  await a.waitFor("id:miaobiChapter-0 >> Chapter A");
  await a.press("id:miaobiChapter-0");
  await a.keyboard.press("escape");
  await a.type("id:miaobiInput", "核对");
  await a.press("id:miaobiSend");
  await a.waitFor("收到了");
  const body = a.requests()[0].body!;
  expect(body.includes("（该章节暂无正文）")).toBe(true);
  expect(body.includes("灯塔") && !body.includes("未引用")).toBe(true);
  expect(a.value("id:draft")).toBe("灯塔");
});
test("妙笔模型跟随文本辅助，临时选择不写偏好，关闭后恢复", async () => {
  const a = await desk(false, 80, { "model.local.profiles.v1": chatModels });
  const show = async () => {
    await a.press("妙笔临时模型");
    await a.waitFor("id:miaobiModelPicker");
  };
  const choose = async (n: number) => {
    await show();
    await a.press("id:miaobiOption-" + n);
  };
  await a.waitFor("跟随默认 · fixture");
  await a.type("id:miaobiInput", "第一问");
  await show();
  await a.waitFor("Ollama · 32K 上下文");
  expect(a.shows("已停用 · 自定义")).toBe(false);
  await a.keyboard.press("mod+enter");
  expect(a.requests().length).toBe(0);
  await a.press("id:miaobiOption-2");
  await a.waitFor("本次使用 · second");
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  expect(JSON.parse(a.requests()[0].body!).model).toBe("second");
  await choose(1);
  await a.waitFor("本次使用 · fixture");
  await choose(0);
  await a.waitFor("跟随默认 · fixture");
  await a.type("id:miaobiInput", "第二问");
  await a.press("id:miaobiSend");
  await a.wait(500);
  expect(JSON.parse(a.requests()[1].body!).model).toBe("fixture");
  await choose(2);
  await a.press("id:rail-妙笔");
  await a.press("id:rail-妙笔");
  await a.waitFor("跟随默认 · fixture");
  expect(a.storage()["model.local.remembered"]).toBe("fixture");
  await show();
  await a.press("修改默认模型");
  await a.waitFor("我的模型");
}, 30000);
test("妙笔临时模型不带入另一部作品", async () => {
  const a = await desk(false, 80, { "model.local.profiles.v1": chatModels });
  await a.press("妙笔临时模型");
  await a.press("id:miaobiOption-2");
  await a.waitFor("本次使用 · second");
  await a.press("书架");
  await a.press("别的作品");
  await a.wait(300);
  if (!a.shows("id:miaobiInput")) await a.press("id:rail-妙笔");
  await a.waitFor("跟随默认 · fixture");
  expect(a.value("id:draft")).toBe("");
  await a.type("id:miaobiInput", "新的故事");
  await a.press("id:miaobiSend");
  await a.waitFor("雾散了");
  expect(JSON.parse(a.requests()[0].body!).model).toBe("fixture");
});
