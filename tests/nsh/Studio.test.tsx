import { open, test, expect } from "nsh/test";
const route = "POST http://127.0.0.1:11434/api/generate";
const opts = { width: 1100, height: 900, platform: "macos" as const };
test("TXT 拆解重启后只发送剩余章节，完整汇总仅含报告", async () => {
  const app = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { body: { done:true,response: "报告甲" } } },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "无关原文");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.press("拆解与写作对话");
  app.onPick(() => [
    {
      name: "合成.txt",
      data: new TextEncoder().encode("第一章 序\n合成甲\n第二章 终\n合成乙"),
    },
  ]);
  await app.press("选择 TXT 分章拆解");
  await app.waitFor("合成 · 共 2 章");
  await app.press("另建拆解作品");
  await app.press("拆解与写作对话");
  await app.press("预览全书汇总");
  await app.waitFor("请先完成逐章拆解");
  await app.press("预览下一章拆解");
  expect(app.requests().length).toBe(0);
  await app.press("确认本机生成");
  await app.waitFor("报告甲");
  const body = app.requests()[0].body!;
  expect(
    body.includes("合成甲") &&
      !body.includes("合成乙") &&
      !body.includes("无关原文"),
  ).toBe(true);
  await app.waitFor("已保存");
  let i = 0;
  const next = await open("../../App.tsx", {
    ...opts,
    storage: app.storage(),
    network: {
      [route]: () => ({
        body: { done:true,response: ++i === 1 ? "报告乙" : "全书小结" },
      }),
    },
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.type("id:localModel", "fixture");
  await next.press("拆解与写作对话");
  await next.press("预览下一章拆解");
  await next.press("确认本机生成");
  await next.waitFor("报告乙");
  expect(next.requests()[0].body!.includes("合成乙")).toBe(true);
  await next.press("预览全书汇总");
  await next.press("确认本机生成");
  await next.waitFor("全书小结");
  await next.press("导出拆书 Markdown");
  const md=next.value("id:reportMarkdown")!;
  for(const value of ["报告甲","报告乙","全书小结","2 / 2"])expect(md.includes(value)).toBe(true);
  expect(md.includes("合成甲")||md.includes("合成乙")).toBe(false);
  expect(next.requests().length).toBe(2);
  const summary = next.requests()[1].body!;
  expect(
    summary.includes("报告甲") &&
      summary.includes("报告乙") &&
      !summary.includes("合成甲"),
  ).toBe(true);
});
test("多轮对话主动确认、失败重试、新线程隔离和灵感留存", async () => {
  let i = 0;
  const app = await open("../../App.tsx", {
    ...opts,
    network: {
      [route]: () =>
        ++i === 1 ? { error: "offline" } : { body: { done:true,response: "答复" + i } },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.press("拆解与写作对话");
  await app.type("id:studioQuestion", "春");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("未能生成，请检查模型后手动重试");
  await app.press("确认本机生成");
  await app.waitFor("答复2");
  await app.press("留作灵感卡");
  await app.type("id:studioQuestion", "夏");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("答复3");
  expect(app.requests()[2].body!.includes("答复2")).toBe(true);
  await app.press("新对话");
  await app.type("id:studioQuestion", "秋");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("答复4");
  expect(app.requests()[3].body!.includes("答复2")).toBe(false);
  await app.press("参考与素材");
  await app.press("灵感卡");
  await app.press("春");
  expect(app.value("id:cardContent")).toBe("答复2");
});
test("对话分组、按回答检索、整组回收、重开恢复与历史隔离", async () => {
  const runs = ["冬", "秋", "春"].map((question, i) => ({
    task: "写作对话",
    turn: { thread: i === 1 ? "2" : "1", question },
    model: "fixture",
    output: "回声" + question,
    time: 1700000000000 - i,
    inputTokens: 1,
    outputTokens: 1,
    applied: false,
  }));
  const raw = JSON.stringify({
    index: 0,
    books: [
      {
        name: "渡口",
        index: 0,
        notes: "",
        chapters: [{ title: "序", body: "", history: [] }],
        runs,
      },
    ],
  });
  let a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  const enter = async () => {
    await a.waitFor("已保存");
    await a.keyboard.press("mod+k");
    await a.type("id:globalQuery", "Agent 写作");
    await a.keyboard.press("enter");
    await a.press("搜索与管理对话");
  };
  await enter();
  await a.type("id:threadGroup", "节气");
  await a.press("设置当前对话分组");
  await a.press("分组 · 节气");
  expect(a.shows("打开对话 · 秋")).toBe(false);
  await a.type("id:threadQuery", "回声春");
  await a.press("回收对话 · 春");
  await a.waitFor("已保存");
  const rows = JSON.parse(a.storage()["library.v1"]).books[0].runs;
  expect(rows.filter((r: any) => r.turn.removed).length).toBe(2);
  expect(rows[1].turn.removed === undefined).toBe(true);
  a = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await enter();
  expect(a.shows("回声冬")).toBe(false);
  await a.type("id:studioQuestion", "续");
  await a.press("预览对话输入");
  expect(a.shows("回声春")).toBe(false);
  await a.press("对话回收站");
  await a.press("分组 · 节气");
  await a.press("恢复对话 · 冬");
  await a.waitFor("回声春");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].runs[2].turn.removed,
  ).toBe(false);
});
test("全回收后新对话避开历史标识", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { body: { done:true,response: "合成回复" } } },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("拆解与写作对话");
  for (const q of ["旧会话", "新会话"]) {
    await a.type("id:studioQuestion", q);
    await a.press("预览对话输入");
    await a.press("确认本机生成");
    await a.waitFor("合成回复");
    if (q === "旧会话") {
      await a.press("搜索与管理对话");
      await a.press("回收对话 · 旧会话");
    }
  }
  await a.waitFor("已保存");
  const runs = JSON.parse(a.storage()["library.v1"]).books[0].runs;
  expect(runs[0].turn.thread !== runs[1].turn.thread).toBe(true);
  expect(a.requests()[1].body!.includes("旧会话")).toBe(false);
});
test("记忆、故事状态、技能和资源逐轮选择与重开", async () => {
  const raw = JSON.stringify({
    index: 0,
    books: [
      {
        name: "渡口",
        index: 0,
        notes: "",
        chapters: [{ title: "序", body: "保密正文", history: [] }],
        cards: [
          { kind: "角色", title: "船夫", content: "黄衣", removed: false },
          { kind: "角色", title: "废弃", content: "废弃秘密", removed: true },
        ],
      },
    ],
  });
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: { body: { done:true,response: "答复" } } },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("拆解与写作对话");
  await a.press("记忆、故事状态与写作资源");
  await a.type("id:context0", "临海");
  await a.type("id:context1", "已出发");
  await a.type("id:context2", "仅写对话");
  await a.type("id:studioQuestion", "问路");
  await a.press("预览对话输入");
  await a.press("带入记忆");
  expect(a.shows("确认本机生成")).toBe(false);
  await a.press("带入故事状态");
  await a.press("带入技能指令");
  await a.press("带入资源 · 船夫");
  await a.press("预览对话输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机生成");
  await a.waitFor("答复");
  const text = a.requests()[0].body!;
  for (const s of ["临海", "已出发", "仅写对话", "黄衣"])
    expect(text.includes(s)).toBe(true);
  for (const s of ["废弃秘密", "保密正文"])
    expect(text.includes(s)).toBe(false);
  await a.type("id:studioQuestion", "返程");
  await a.press("预览对话输入");
  await a.press("确认本机生成");
  await a.waitFor("已保存");
  for (const s of ["临海", "已出发", "仅写对话", "黄衣"])
    expect(a.requests()[1].body!.includes(s)).toBe(false);
  const next = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.press("拆解与写作对话");
  await next.press("记忆、故事状态与写作资源");
  expect(next.value("id:context1")).toBe("已出发");
  expect(next.shows("带入记忆")).toBe(true);
});
test("文档选择失败不建书，Markdown 独立建书源文重开", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "原稿");
  await a.press("工具");
  await a.press("拆解与写作对话");
  const pick = "选择 Markdown、Word DOCX 或 EPUB 提取文字";
  a.onPick(() => [{ name: "坏.docx", data: new Uint8Array([1, 2]) }]);
  await a.press(pick);
  await a.waitFor("文档无法读取，请检查 UTF-8、UTF-16、GB18030 文本、DOCX 或 EPUB");
  expect(a.shows("另建拆解作品")).toBe(false);
  const body = "# 渡口\n**原文**";
  a.onPick(() => [{ name: "合成.md", data: new TextEncoder().encode(body) }]);
  await a.press(pick);
  await a.press("另建拆解作品");
  await a.waitFor("已保存");
  const books = JSON.parse(a.storage()["library.v1"]).books;
  expect(books.length).toBe(2);
  expect(books[0].chapters[0].body).toBe("原稿");
  expect(a.requests().length).toBe(0);
  const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  expect(cold.value("id:draft")).toBe(body);
});
test("文件仅本轮带入，不清问题或自动建书", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { body: { done:true,response: "合成回复" } } },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fixture");
  await a.press("拆解与写作对话");
  await a.type("id:studioQuestion", "分析");
  a.onPick(() => [
    { name: "合成.txt", data: new TextEncoder().encode("文件标记甲") },
  ]);
  await a.press("选择 TXT 分章拆解");
  await a.press("仅本轮带入文件文字");
  expect(a.value("id:studioQuestion")).toBe("分析");
  await a.press("预览对话输入");
  await a.press("移除本轮文件");
  expect(a.shows("确认本机生成")).toBe(false);
  await a.press("仅本轮带入文件文字");
  await a.press("预览对话输入");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机生成");
  await a.waitFor("合成回复");
  expect(a.requests()[0].body!.includes("文件标记甲")).toBe(true);
  await a.type("id:studioQuestion", "再问");
  await a.press("预览对话输入");
  await a.press("确认本机生成");
  await a.waitFor("已保存");
  expect(a.requests()[1].body!.includes("文件标记甲")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).books.length).toBe(1);
});

for (const remote of [false, true]) {
  test(
    (remote ? "云端" : "本机") +
      "普通单章拆解可等待超过 90 秒，停止汇总会丢弃迟到回复",
    async () => {
      let calls = 0;
      const endpoint = remote
        ? "POST https://api.deepseek.com/chat/completions"
        : route;
      const app = await open("../../App.tsx", {
        ...opts,
        clock: {},
        network: {
          [endpoint]: () => {
            const content = ++calls === 1 ? "慢速章节" : "迟到汇总";
            const body = JSON.stringify(
              remote
                ? { choices: [{ message: { content }, finish_reason: "stop" }] }
                : { done: true, response: content },
            );
            return {
              body: body.slice(0, 2),
              parts: [{ body: body.slice(2), delay: 95000 }],
            };
          },
        },
      });
      await app.waitFor("尚未写入");
      await app.press("继续写作");
      await app.type("id:draft", "潮水退去");
      await app.press("工具");
      await app.type(
        "id:localModel",
        remote ? "[远程:deepseek] sample" : "fixture",
      );
      async function generate() {
        if (remote) {
          await app.press("核对云端请求");
          await app.type("id:remoteKey", "fixture-key-once");
          await app.press("确认发送这一次");
        } else await app.press("确认本机生成");
      }
      await app.press("拆解与写作对话");
      await app.press("预览下一章拆解");
      await generate();
      await app.waitUntil(() => app.requests().length === 1);
      await app.clock!.fastForward(91000);
      expect(app.shows("停止拆解")).toBe(true);
      await app.clock!.fastForward(5000);
      await app.waitFor("慢速章节");
      await app.press("预览全书汇总");
      await generate();
      await app.waitUntil(() => app.requests().length === 2);
      await app.press("停止生成报告");
      await app.clock!.fastForward(96000);
      expect(app.shows("迟到汇总")).toBe(false);
      expect(JSON.parse(app.storage()["library.v1"]).books[0].runs.length).toBe(
        1,
      );
      expect(app.shows("预览全书汇总")).toBe(true);
    },
  );
}
