import { expect, open, test } from "nsh/test";
import { chapter, decode, initial } from "../../src/core/library";

const generate = "POST http://127.0.0.1:11434/api/generate";
const replacement = "潮水涨了。";

function fixture(body: string) {
  const data = initial();
  data.preferences.quickPolish = true;
  const b = data.books[0];
  b.name = "旧港";
  b.workflowModel = "local";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "灯塔",
    targetWords: "120",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "旧港风云", chapterCount: 2 }],
  };
  b.chapters = [1, 2].map((n) => ({
    ...chapter(n),
    body: n === 1 ? body : "",
    bookmark: n === 1 ? 0 : -1,
    workflowId: "c" + n,
    prosePlan: { summary: "港口", detail: "海潮", expanded: true },
  }));
  return { "library.v1": JSON.stringify(data) };
}
async function desk(body: string) {
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1216,
    height: 780,
    clock: {},
    storage: fixture(body),
    network: {
      [generate]: () => ({
        body: { response: replacement, done: true },
        delay: 12000,
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type Desk = Awaited<ReturnType<typeof desk>>;
const book = (a: Desk) => decode(a.storage()["library.v1"]).books[0];
async function rewrite(a: Desk) {
  await a.press("自动生文");
  await a.press("id:workflow-重写");
  await a.press("开始重写");
  await a.waitFor("id:workflowDraftLocked");
  await a.waitUntil(() => a.requests().length === 1);
  expect(a.enabled("排版")).toBe(false);
  expect(a.enabled("取词")).toBe(false);
}

async function blocked(input: Promise<void>) {
  const reason = await input.then(
    () => "",
    (e) => String(e),
  );
  expect(reason.includes("not editable")).toBe(true);
}
async function readOnly(a: Desk, body: string) {
  const title = a.value("id:chapterTitle");
  await blocked(a.type("id:chapterTitle", "改题"));
  expect(a.value("id:chapterTitle")).toBe(title);
  await blocked(a.type("id:draft", "键入"));
  await blocked(a.paste("id:draft", { text: "粘贴" }));
  await blocked(a.compose("id:draft", "shuru"));
  await a.press("回到本章标记");
  await a.keyboard.press("mod+a");
  await a.keyboard.press("mod+c");
  expect(a.clipboard()).toBe(body);
  expect(a.enabled("粗体")).toBe(false);
  expect(a.enabled("润色选区 · 先预览")).toBe(false);
  expect(a.enabled("清除格式")).toBe(false);
  expect(a.enabled("清除选择")).toBe(true);
  for (const key of [
    "mod+b",
    "a",
    "space",
    "mod+x",
    "mod+v",
    "enter",
    "delete",
    "backspace",
    "mod+z",
    "mod+shift+z",
    "mod+y",
  ]) {
    await a.press("回到本章标记");
    await a.keyboard.press("mod+a");
    expect(a.enabled("复制选区")).toBe(true);
    await a.keyboard.press(key);
    expect([key, a.value("id:draft")]).toEqual([key, body]);
  }
  expect(a.shows("id:richDraft")).toBe(false);
  expect(a.value("id:draft")).toBe(body);
  expect(a.enabled("id:draft-undo")).toBe(false);
  expect(a.enabled("id:draft-redo")).toBe(false);
  await a.wait(400);
  const b = book(a);
  expect(b.chapters[0].title).toBe(title);
  expect(b.chapters[0].body).toBe(body);
  expect(!!b.chapters[0].rich).toBe(false);
  expect(b.workflow?.status).toBe("running");
}

test("切回普通写作仍锁定重写章，键入粘贴及撤回不能改稿，保留复制和退出", async () => {
  const a = await desk("旧港");
  await a.type("id:draft", "听潮");
  const original = a.value("id:draft")!;
  expect(a.enabled("id:draft-undo")).toBe(true);
  await rewrite(a);
  await a.press("普通编辑");
  await a.waitFor("id:rail-妙笔");
  for (const tool of ["排版", "取词", "取名", "画师"])
    expect(a.enabled(tool)).toBe(false);
  for (const tool of ["字体", "偏好", "背景", "替换", "历史", "退出"])
    expect(a.enabled(tool)).toBe(true);
  await readOnly(a, original);
  await a.press("自动生文");
  await a.press("停止重写");
  expect(a.shows("id:workflowDraftLocked")).toBe(false);
  expect(a.enabled("排版")).toBe(true);
  await a.type("id:draft", "归来");
  expect(a.value("id:draft")!.includes("归来")).toBe(true);
});

test("富文本输入宿主在重写期间仍能选择和查找，待确认自动交回章题与正文", async () => {
  const original = "潮来。\n潮去。";
  const a = await desk(original);
  expect(a.shows("id:formattedDraft")).toBe(true);
  await rewrite(a);
  await readOnly(a, original);
  await a.press("替换");
  await a.type("id:find", "潮");
  await a.press("下一个匹配");
  expect(a.shows("清除选择")).toBe(false);
  await a.keyboard.press("right");
  await a.keyboard.press("shift+left");
  expect(a.enabled("粗体")).toBe(false);
  await a.keyboard.press("escape");
  await a.wait(12500);
  await a.waitFor("接受本章");
  expect(a.shows("id:workflowDraftLocked")).toBe(false);
  expect(a.value("id:draft")).toBe(replacement);
  await a.type("id:chapterTitle", "归航");
  await a.type("id:draft", "作者手改");
  await a.keyboard.press("mod+a");
  expect(a.enabled("润色选区 · 先预览")).toBe(true);
  expect(a.enabled("粗体")).toBe(true);
  await a.wait(400);
  const b = book(a);
  expect(b.workflow?.status).toBe("review_required");
  expect(b.chapters[0].title.includes("归航")).toBe(true);
  expect(b.chapters[0].body.includes("作者手改")).toBe(true);
  expect(b.chapters[0].history.includes(original)).toBe(true);
  expect(a.requests().length).toBe(1);
});

test("自动模式可编辑其他章的标题和正文，取词随主动改稿锁及编辑模式切换", async () => {
  const a = await desk("海风");
  await rewrite(a);
  await a.press("id:chapter-1");
  expect(a.shows("id:workflowDraftLocked")).toBe(false);
  expect(a.enabled("排版")).toBe(true);
  expect(a.enabled("取词")).toBe(false);
  await a.type("id:chapterTitle", "海港");
  await a.paste("id:draft", { text: "不受影响的第二章" });
  await a.press("普通编辑");
  await a.waitFor("id:rail-妙笔");
  expect(a.enabled("取词")).toBe(true);
  await a.press("id:chapter-0");
  await a.waitFor("id:workflowDraftLocked");
  expect(a.enabled("排版")).toBe(false);
  await a.wait(400);
  const b = book(a);
  expect(b.workflow?.status).toBe("running");
  expect(b.chapters[0].body).toBe("海风");
  expect(b.chapters[1].title.includes("海港")).toBe(true);
  expect(b.chapters[1].body).toBe("不受影响的第二章");
});

test("空白首章暂停后可手动排版，恢复时重新只读，停止后可继续键入", async () => {
  const a = await desk("");
  await a.press("自动生文");
  await a.press("开始生成");
  await a.waitFor("id:workflowDraftLocked");
  await a.waitUntil(() => a.requests().length === 1);
  expect(a.shows("id:emptyDraftHint")).toBe(false);
  await a.press("暂停生成");
  await a.waitFor("继续生成");
  expect(a.shows("id:workflowDraftLocked")).toBe(false);
  expect(a.enabled("排版")).toBe(true);
  expect(a.enabled("取词")).toBe(false);
  await a.press("继续生成");
  await a.waitFor("id:workflowDraftLocked");
  await a.waitUntil(() => a.requests().length === 2);
  await blocked(a.type("id:draft", "不允许改动"));
  await a.press("停止自动生成");
  expect(a.enabled("取词")).toBe(true);
  await a.type("id:draft", "改由作者接手");
  await a.wait(400);
  expect(book(a).chapters[0].body).toBe("改由作者接手");
});

test("已进入排版页后后台锁定，仍可全选复制，解锁时载入最新正文", async () => {
  const a = await open("../WorkflowTypesetHarness.tsx", {
    storage: fixture("旧港"),
    platform: "macos",
    width: 1216,
    height: 780,
    clock: {},
  });
  await a.waitFor("id:richDraft");
  expect(a.enabled("一键排版")).toBe(true);
  await a.press("后台重写");
  await a.waitFor("running");
  for (const tool of ["粗体", "编号", "清除格式", "一键排版", "撤销", "重做"])
    expect(a.enabled(tool)).toBe(false);
  expect(a.enabled("完成排版")).toBe(true);
  await blocked(a.type("id:richDraft", "不能改动"));
  await a.press("全选");
  await a.keyboard.press("mod+c");
  expect(a.clipboard()).toBe("旧港");
  await a.keyboard.press("mod+b");
  await a.keyboard.press("backspace");
  expect(a.value("id:richDraft")).toBe("旧港");
  await a.press("交回正文");
  await a.waitFor("review_required");
  expect(a.value("id:richDraft")).toBe("改写后的本章。");
  expect(a.enabled("一键排版")).toBe(true);
  await a.type("id:richDraft", "作者手改");
  await a.wait(400);
  expect(book(a).chapters[0].body.includes("作者手改")).toBe(true);
});
