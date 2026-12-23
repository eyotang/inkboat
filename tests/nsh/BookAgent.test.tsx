import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
const question = "找出灯塔的线索";
function fixture() {
  const l = initial();
  const b = l.books[0];
  b.name = "同名";
  b.chapters[0].body = "本书灯塔的窗户亮了。";
  b.notes = "第一本设定";
  b.cards.push(
    { kind: "角色", title: "甲", content: "港口值班员", removed: false },
    { kind: "角色", title: "乙", content: "废稿禁止回传", removed: true },
    {
      kind: "角色",
      title: "丙",
      content: "未核对旧卡",
      removed: false,
      referenceId: 88,
    },
  );
  l.books.push({ ...book(2), name: "同名", localBookId: 2 });
  l.books[1].chapters[0].body = "异书禁止回传";
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const opts = {
  width: 756,
  height: 550,
  platform: "macos" as const,
  storage: fixture(),
};
const native = "POST http://127.0.0.1:11434/api/chat";
const compatible = "POST http://127.0.0.1:11434/v1/chat/completions";
function call(name: string, args: object = {}) {
  return {
    message: {
      role: "assistant",
      content: "",
      tool_calls: [{ function: { name, arguments: args } }],
    },
    done: true,
    done_reason: "stop",
    eval_count: 3,
  };
}
const output = {
  done: true,
  done_reason: "stop",
  message: { role: "assistant", content: "第一章有光。" },
  eval_count: 5,
};
async function setup(network: any, v1 = false, input = question) {
  const a = await open("../../App.tsx", { ...opts, network });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", v1 ? "[v1] fixture" : "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", input);
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  return a;
}
test("本机 Agent 先查目录再读正文，逐次核对一次，历史只存最终回答", async () => {
  const replies = [
    call("list_chapters"),
    call("read_chapter", { chapterId: "1", purpose: "context" }),
    output,
  ];
  const a = await setup({ [native]: () => ({ body: replies.shift() }) });
  await a.waitFor("本书工具 · 章节目录");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("本书灯塔")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 读取章节");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("本书灯塔")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("第一章有光。");
  await a.wait(360);
  expect(a.requests().length).toBe(3);
  const final = a.requests()[2].body!;
  expect(final.includes("本书灯塔")).toBe(true);
  expect(final.includes("异书禁止")).toBe(false);
  const l = JSON.parse(a.storage()["library.v1"]);
  console.log("本书回传", JSON.stringify(JSON.parse(final).messages.slice(-2)));
  expect(l.books[0].runs.length).toBe(1);
  expect(l.books[0].runs[0].outputTokens).toBe(11);
  expect(l.books[0].runs[0].turn.question).toBe(question);
  expect(l.books[1].runs.length).toBe(0);
  expect(l.books[0].chapters[0].body).toBe("本书灯塔的窗户亮了。");
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.waitFor("第一章有光。");
  expect(b.requests().length).toBe(0);
});
test("兼容模型只见有效本书资料，按调用编号回传", async () => {
  const replies = [
    {
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            content: null,
            tool_calls: [
              {
                id: "t1",
                type: "function",
                function: { name: "read_references", arguments: "{}" },
              },
            ],
          },
        },
      ],
    },
    { choices: [{ finish_reason: "stop", message: { content: "已查资料" } }] },
  ];
  const a = await setup(
    { [compatible]: () => ({ body: replies.shift() }) },
    true,
  );
  await a.waitFor("本书工具 · 读取资料");
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  await a.waitFor("已查资料");
  const final = a.requests()[1].body!;
  expect(final.includes("港口值班员")).toBe(true);
  expect(final.includes("废稿禁止")).toBe(false);
  expect(final.includes("未核对旧卡")).toBe(false);
  expect(JSON.parse(final).messages.at(-1).tool_call_id).toBe("t1");
});
test("取消检索、切换对话不回传、不写历史", async () => {
  const a = await setup({
    [native]: { body: call("search_chapters", { terms: ["灯塔"] }) },
  });
  await a.waitFor("本书工具 · 检索原文");
  await a.press("取消工具对话");
  expect(a.shows("确认回传本次结果")).toBe(false);
  expect(a.value("id:studioQuestion")).toBe(question);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 检索原文");
  await a.press("新对话");
  expect(a.shows("确认回传本次结果")).toBe(false);
  expect(a.requests().length).toBe(2);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
const draft = {
  chapterId: "1",
  baseVersion: 0,
  title: "补写海风",
  content: "海风把灯塔的窗户推开了。",
};
for (const [name, body] of [
  ["未知工具", call("delete_book")],
  ["未读取就改稿", call("save_draft", draft)],
  ["跨书参数", call("read_chapter", { chapterId: "1", bookId: 2 })],
  ["截断工具", { ...call("read_book"), done_reason: "length" }],
] as const)
  test(name + "被拒绝", async () => {
    const a = await setup({ [native]: { body } });
    await a.waitFor("工具对话未完成，未写入历史");
    expect(a.shows("确认回传本次结果")).toBe(false);
    expect(a.requests().length).toBe(1);
    expect(a.value("id:studioQuestion")).toBe(question);
  });
async function suggest(
  version = 0,
  input = "请原样提交以下定稿：" + draft.content,
) {
  const replies = [
    call("read_chapter", { chapterId: "1", purpose: "revision" }),
    call("save_draft", { ...draft, baseVersion: version }),
  ];
  const a = await setup(
    { [native]: () => ({ body: replies.shift() }) },
    false,
    input,
  );
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.wait(450);
  console.log("候选依据", JSON.parse(a.requests()[1].body!).messages.at(-1));
  return a;
}
test("改稿候选重开后对照采用，只替换原章并留存版本", async () => {
  const a = await suggest();
  await a.waitFor("已保存改稿候选，原文未改动");
  const old = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(old.chapters[0].body).toBe("本书灯塔的窗户亮了。");
  expect(old.runs[0].applied).toBe(false);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  expect(b.shows("确认采用候选正文")).toBe(false);
  await b.press("对照原文");
  await b.press("确认采用候选正文");
  await b.wait(450);
  const books = JSON.parse(b.storage()["library.v1"]).books;
  expect(books[0].chapters[0].history[0]).toBe(old.chapters[0].body);
  expect(books[0].chapters[0].body).toBe(draft.content);
  expect(Object.values(books[0].chapters[0].aiDays).length).toBe(0);
  expect(books[0].runs[0].applied).toBe(true);
  expect(books[1].chapters[0].body).toBe("异书禁止回传");
  expect(b.requests().length).toBe(0);
});
test("正文手改后不让候选覆盖，可放弃候选", async () => {
  const a = await suggest();
  await a.waitFor("已保存改稿候选，原文未改动");
  const data = JSON.parse(a.storage()["library.v1"]);
  data.books[0].chapters[0].body = "作者改过";
  const raw = JSON.stringify(data);
  const b = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.waitFor("原章已变化，不能覆盖。请重新读取章节。");
  expect(b.shows("确认采用候选正文")).toBe(false);
  await b.press("放弃候选");
  await b.wait(450);
  const book = JSON.parse(b.storage()["library.v1"]).books[0];
  expect(book.chapters[0].body).toBe("作者改过");
  expect(book.runs[0].revision.declined).toBe(true);
});
test("拒绝错误改稿版本", async () => {
  const a = await suggest(498);
  await a.waitFor("工具对话未完成，未写入历史");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
test("拒绝模型冒充作者定稿", async () => {
  const a = await suggest(0, "请帮我重写");
  await a.waitFor("工具对话未完成，未写入历史");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
for (const valid of [true, false])
  test(
    valid
      ? "直接进入 Agent，确认原话后单独生成，不夹带工具历史"
      : "拒绝虚构的作者原话",
    async () => {
      const replies = [
        call("read_chapter", { chapterId: "1", purpose: "revision" }),
        call("write_prose", {
          chapterId: "1",
          baseVersion: 0,
          title: "补写海风",
          quotes: [valid ? "加一点海风" : "多写些大雨"],
        }),
        { ...output, message: { role: "assistant", content: draft.content } },
      ];
      const a = await open("../../App.tsx", {
        ...opts,
        network: { [native]: () => ({ body: replies.shift() }) },
      });
      await a.waitFor("已保存");
      await a.press("Agent 写作");
      await a.type("id:agentModel", "fiction");
      await a.type("id:studioQuestion", "加一点海风，重写第一章");
      await a.press("预览本书工具对话");
      await a.press("确认请求工具对话");
      await a.waitFor("本书工具 · 读取章节");
      await a.press("确认回传本次结果");
      if (!valid) {
        await a.waitFor("工具对话未完成，未写入历史");
        expect(a.requests().length).toBe(2);
        return;
      }
      await a.waitFor("本书工具 · 生成改稿候选");
      expect(a.requests().length).toBe(2);
      await a.press("确认生成改稿候选");
      await a.waitFor("已保存改稿候选，原文未改动");
      await a.wait(400);
      const req = JSON.parse(a.requests()[2].body!);
      expect(req.messages.length).toBe(2);
      expect("tools" in req).toBe(false);
      const payload = JSON.parse(req.messages[1].content);
      expect(payload.原文).toBe("本书灯塔的窗户亮了。");
      expect(payload.作者要求).toBe("加一点海风，重写第一章");
      const b = JSON.parse(a.storage()["library.v1"]).books[0];
      expect(b.chapters[0].body).toBe(payload.原文);
      expect(b.runs[0].output).toBe(draft.content);
      await a.press("放弃候选");
      await a.type("id:studioQuestion", "换个话题");
      await a.press("预览本书工具对话");
      await a.press("确认请求工具对话");
      expect(a.requests()[3].body!.includes(draft.content)).toBe(false);
    },
  );
