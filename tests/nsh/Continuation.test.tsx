import { expect, open, test } from "nsh/test";
import { chapter, initial, type DocumentNode } from "../../src/core/library";

const post = "POST http://127.0.0.1:11434/api/generate";
const line = (response: string, done: boolean) =>
  JSON.stringify({
    response,
    done,
    ...(done ? { done_reason: "stop", eval_count: 4 } : {}),
  }) + "\n";
const seed = "入夜以后，旧码头的木门轻轻响了一声。";
async function setup(
  options: {
    body?: string;
    formatted?: boolean;
    delay?: number;
    disabled?: boolean;
    missing?: boolean;
    incomplete?: boolean;
  } = {},
) {
  const data = initial(),
    b = data.books[0],
    c = b.chapters[0];
  c.body = options.body ?? "";
  if (options.formatted) {
    const doc: DocumentNode = {
      type: "doc",
      content: c.body.split("\n").map((text) => ({
        type: "paragraph",
        content: [{ type: "text", text, marks: [{ type: "bold" }] }],
      })),
    };
    c.rich = doc;
    c.formatted = { body: c.body, doc };
  }
  b.chapters.push({ ...chapter(2), body: "第二章的秘密" });
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    storage: {
      "library.v1": JSON.stringify(data),
      ...(!options.missing ? { "model.local.remembered": "fiction" } : {}),
      ...(options.disabled
        ? { ew_ai_copilot_config: '{"enabled":false}' }
        : {}),
    },
    network: {
      [post]: {
        body: line("雨停了。", false),
        parts: [
          {
            body: line("\n船回来了。", !options.incomplete),
            delay: options.delay ?? 110,
          },
        ],
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof setup>>;
async function read(a: App) {
  await a.wait(360);
  await a.waitFor("已保存");
  return JSON.parse(a.storage()["library.v1"]).books[0];
}
const text = "雨停了。\n船回来了。";
test("关闭被动补全后仍能从句中手动续写，一次撤销恢复原文和两套字数", async () => {
  const a = await setup({
    disabled: true,
    delay: 530,
    body: seed,
    formatted: true,
  });
  await a.type("id:draft", "尾");
  await a.keyboard.press("left");
  await a.keyboard.press("mod+/");
  await a.wait(200);
  expect(a.value("id:draft")).toBe(seed + "雨停了。尾");
  expect(a.shows("AI思考中...")).toBe(true);
  await a.wait(630);
  expect(a.value("id:draft")).toBe(seed + text + "尾");
  expect(a.requests().length).toBe(1);
  const payload = JSON.parse(a.requests()[0].body!);
  expect(payload.prompt.includes("尾")).toBe(false);
  expect(payload.prompt.includes("第二章的秘密")).toBe(false);
  expect(payload.options.temperature).toBe(0.8);
  const b = await read(a),
    c = b.chapters[0];
  expect(b.runs[0].output).toBe(text);
  expect(b.runs[0].applied).toBe(true);
  expect(Object.values(c.aiDays)[0]).toBe(9);
  expect(Object.values(c.textStats.aiDays)[0]).toBe(7);
  expect(c.history[0]).toBe(seed + "尾");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(seed + "尾");
  expect(Object.values((await read(a)).chapters[0].aiDays)[0]).toBe(0);
  await a.press("id:draft-redo");
  expect(a.value("id:draft")).toBe(seed + text + "尾");
  expect(Object.values((await read(a)).chapters[0].aiDays)[0]).toBe(9);
});
test("Alt+/ 对齐加粗多段稿，跨行插入后继续键入，按步骤撤销", async () => {
  const body = "入夜。\n" + seed;
  const a = await setup({ body, formatted: true });
  await a.type("id:draft", "风");
  await a.keyboard.press("alt+/");
  await a.wait(450);
  expect(a.value("id:draft")).toBe(body + "风" + text);
  expect(
    (await read(a)).chapters[0].rich.content[0].content[0].marks[0].type,
  ).toBe("bold");
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe(body + "风" + text + "x");
  await a.press("id:draft-undo");
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(body + "风");
});
test("前文为空、划词和没有模型时都不发送，也不开模型草稿", async () => {
  const a = await setup({ missing: true });
  await a.type("id:draft", "x");
  await a.keyboard.press("backspace");
  await a.keyboard.press("mod+/");
  await a.waitFor("请先输入内容或选中文本后再触发 AI");
  await a.type("id:draft", seed);
  await a.keyboard.press("mod+/");
  await a.waitFor("还没有可用模型：请先到「模型管理」添加并启用一个文本模型");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+/");
  await a.waitFor("id:selectionMenu");
  expect(a.shows("id:modelDraft")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("流入途中改稿保留已显示的部分和作者改动，迟到的分片丢弃", async () => {
  const a = await setup({ delay: 750 });
  await a.type("id:draft", seed);
  await a.keyboard.press("mod+/");
  await a.wait(200);
  await a.type("id:draft", "改");
  await a.wait(870);
  expect(a.value("id:draft")).toBe(seed + "雨停了。改");
  const b = await read(a);
  expect(b.runs.length).toBe(0);
  expect(Object.values(b.chapters[0].aiDays)[0]).toBe(4);
});
test("切章中止快捷续写，第二章保持原样", async () => {
  const a = await setup({ delay: 650 });
  await a.type("id:draft", seed);
  await a.keyboard.press("mod+/");
  await a.wait(180);
  await a.press("id:chapter-1");
  await a.wait(820);
  expect(a.value("id:draft")).toBe("第二章的秘密");
  await a.press("id:chapter-0");
  expect(a.value("id:draft")).toBe(seed + "雨停了。");
  expect((await read(a)).runs.length).toBe(0);
});
test("流未正常结束时不记成成功调用，收到的正文可一次撤销", async () => {
  const a = await setup({ incomplete: true });
  await a.type("id:draft", seed);
  await a.keyboard.press("mod+/");
  await a.waitFor("续写中断，已保留收到的正文");
  expect(a.value("id:draft")).toBe(seed + text);
  expect(a.shows("id:formattedDraft")).toBe(true);
  expect((await read(a)).runs.length).toBe(0);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(seed);
});
test("多段正文停笔显示原位建议，确认之前不写入，Tab 采纳后可撤销", async () => {
  const body = "入夜。\n" + seed;
  const a = await setup({ body });
  await a.type("id:draft", "忽然");
  await a.waitFor("id:inlineGhost", { timeout: 3700 });
  expect(a.value("id:draft")).toBe(body + "忽然");
  await a.keyboard.press("tab");
  await a.wait(200);
  expect(a.value("id:draft")).toBe(body + "忽然" + text);
  await a.press("id:draft-undo");
  expect(a.value("id:draft")).toBe(body + "忽然");
});
