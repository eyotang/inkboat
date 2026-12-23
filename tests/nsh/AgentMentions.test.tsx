import { test, open, expect } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";
function call(name: string, args: object) {
  return {
    done: true,
    message: {
      content: "",
      role: "assistant",
      tool_calls: [{ function: { name, arguments: args } }],
    },
  };
}
async function launch() {
  const d = initial();
  delete d.starterId;
  d.books[0].name = "渡口";
  d.books[0].chapters[0].title = "初见";
  d.books[0].chapters[0].body = "未发送的本书原文";
  for (const id of [2, 3]) {
    const b = book(id);
    b.studySource = true;
    b.localBookId = id;
    b.name = "江上 月";
    const c = b.chapters[0];
    c.title = "早潮";
    c.body = "不应外送的原文" + id;
    c.agentPace = {
      key: studyHash(JSON.stringify({ 章题: c.title, 正文: c.body })),
      oneLine: "小舟在落潮前启程" + id,
      info: 0,
      payoffCount: 0,
      payoffTypes: [],
      payoffPeak: 0,
      details: {
        events: ["起风"],
        hooks: ["能否靠岸"],
        payoffs: [],
        planted: [],
        paid: [],
      },
    };
    d.books.push(b);
  }
  d.lastBookId = 3;
  const replies = [
    call("read_breakdown", { projectId: "3", chapterNo: 1 }),
    {
      done: true,
      message: { role: "assistant", content: "潮水给归程设下时限。" },
    },
  ];
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1320,
    height: 880,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      "POST http://127.0.0.1:11434/api/chat": () => ({ body: replies.shift() }),
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  return a;
}
test("同名参考书按编号引用，确认前不发送章节卡，工具只读指定项目，记录保留引用", async () => {
  const a = await launch();
  await a.type("id:studioQuestion", "分析开篇 @江");
  await a.waitFor("引用 参考书 · 江上 月 #2");
  await a.press("引用 参考书 · 江上 月 #3");
  await a.waitFor("参考书 · 江上 月 #3 ×");
  expect(a.value("id:studioQuestion")).toBe("分析开篇 @江上 月 ");
  await a.press("预览本书工具对话");
  await a.waitFor("确认请求工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 读取拆书资料");
  const text = a.requests()[0].body!;
  expect(text.includes("不应外送的原文")).toBe(false);
  expect(text.includes("小舟在落潮前启程")).toBe(false);
  const prompt = JSON.parse(text).messages.find(
    (x: { role: string }) => x.role === "user",
  ).content;
  expect(prompt.includes('"kind":"breakdown","id":3,"title":"江上 月"')).toBe(
    true,
  );
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  await a.waitFor("潮水给归程设下时限。");
  const sent = a.requests()[1].body!;
  expect(sent.includes("小舟在落潮前启程3")).toBe(true);
  expect(
    sent.includes("小舟在落潮前启程2") || sent.includes("不应外送的原文"),
  ).toBe(false);
  await a.wait(450);
  const turn = decode(a.storage()["library.v1"]).books[0].runs[0].turn!;
  expect(turn.references?.[0].id).toBe(3);
  expect(a.shows("参考书 · 江上 月 #3 ×")).toBe(false);
});
test("章节与参考书可共存，移除单条撤销预览，删掉 @ 后不会隐式带回", async () => {
  const a = await launch();
  await a.type("id:studioQuestion", "比较 @初");
  await a.press("引用 章节 · 初见 #1");
  await a.type("id:studioQuestion", "和 @江");
  await a.press("引用 参考书 · 江上 月 #2");
  await a.waitFor("章节 · 初见 #1 ×");
  await a.press("预览对话输入");
  await a.waitFor("确认本机生成");
  expect(
    a
      .texts()
      .some(
        (t) =>
          t.includes("最近对话") &&
          t.includes("breakdown") &&
          t.includes("chapter") &&
          !t.includes("未发送的本书原文"),
      ),
  ).toBe(true);
  await a.press("章节 · 初见 #1 ×");
  expect(a.shows("确认本机生成")).toBe(false);
  expect(a.value("id:studioQuestion")).toBe("比较 和 @江上 月 ");
  await a.clear("id:studioQuestion");
  await a.type("id:studioQuestion", "改写");
  expect(a.shows("参考书 · 江上 月 #2 ×")).toBe(false);
  await a.type("id:studioQuestion", "改写 @江上 月 ");
  await a.press("预览对话输入");
  expect(
    a.texts().some((t) => t.includes("最近对话") && t.includes("本轮参考")),
  ).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("引用后的单个空格也触发两次退格，删除后光标留在原位", async () => {
  const a = await launch();
  await a.type("id:studioQuestion", "🌊 比较 @江");
  await a.press("引用 参考书 · 江上 月 #3");
  await a.keyboard.press("backspace");
  expect(a.value("id:studioQuestion")).toBe("🌊 比较 @江上 月 ");
  await a.waitFor("已选中 · 参考书 · 江上 月 #3 ×");
  await a.keyboard.press("backspace");
  expect(a.value("id:studioQuestion")).toBe("🌊 比较 ");
  expect(a.shows("已选中 · 参考书 · 江上 月 #3 ×")).toBe(false);
});
test("左右键跨过整个引用，移开光标取消选中，正向删除保留后文", async () => {
  const a = await launch(),
    field = "id:studioQuestion";
  await a.type(field, "@初 尾");
  await a.press("引用 章节 · 初见 #1");
  await a.keyboard.press("left");
  await a.keyboard.press("left");
  await a.keyboard.press("delete");
  expect(a.shows("已选中 · 章节 · 初见 #1 ×")).toBe(true);
  await a.keyboard.press("right");
  await a.waitFor("章节 · 初见 #1 ×");
  await a.keyboard.press("backspace");
  expect(a.shows("已选中 · 章节 · 初见 #1 ×")).toBe(true);
  await a.keyboard.press("left");
  await a.keyboard.press("delete");
  expect(a.value(field)).toBe("@初见 尾");
  await a.keyboard.press("delete");
  expect(a.value(field)).toBe("尾");
  await a.type(field, "中");
  expect(a.value(field)).toBe("中尾");
});
test("输入法开始组词后清除退格选中，结束后需重新选中", async () => {
  const a = await launch(),
    field = "id:studioQuestion";
  await a.type(field, "请读 @初");
  await a.press("引用 章节 · 初见 #1");
  await a.keyboard.press("backspace");
  expect(a.shows("已选中 · 章节 · 初见 #1 ×")).toBe(true);
  await a.compose(field, "feng");
  expect(a.shows("已选中 · 章节 · 初见 #1 ×")).toBe(false);
  await a.compose(field, "");
  await a.keyboard.press("backspace");
  expect(a.value(field)).toBe("请读 @初见 ");
  expect(a.shows("已选中 · 章节 · 初见 #1 ×")).toBe(true);
});
