import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { prepareMaterial, materialText } from "../../src/core/materials";
import { draftRef } from "../../src/core/drafts";
import { parseCreationDraft } from "../../src/core/creationDraft";
const url = "POST http://127.0.0.1:11434/api/chat";
function call(name?: string, args?: unknown) {
  return {
    body: {
      done: true,
      message: name
        ? {
            role: "assistant",
            content: "",
            tool_calls: [{ function: { name, arguments: args } }],
          }
        : { role: "assistant", content: "已核对。" },
    },
  };
}
const options = { width: 1100, height: 800, platform: "macos" as const };
async function start(
  data: ReturnType<typeof initial>,
  replies: ReturnType<typeof call>[],
) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [url]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "按要求准备写作");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  return a;
}
function fixture() {
  const data = initial(),
    b = data.books[0];
  for (const [i, name] of ["小满", "白露"].entries()) {
    const material = prepareMaterial(
      b,
      [],
      { entity: "character", fields: { name, background: "候选身世" + i } },
      [],
    );
    b.runs.unshift({
      time: 10 + i,
      task: "写作对话",
      inputTokens: 0,
      outputTokens: 0,
      model: "fixture",
      turn: { thread: "1", question: "创建人物", material },
      output: materialText(material),
      applied: false,
    });
  }
  return data;
}
test("核对候选列表后只采用指定资料，批准前后都不夹带其他人物设定", async () => {
  const data = fixture(),
    b = data.books[0],
    id = draftRef(b, b.runs[0])!.draftId;
  const a = await start(data, [
    call("read_book", { view: "drafts" }),
    call("confirm_materials", { draftIds: [id] }),
    call(),
  ]);
  await a.waitFor("本书工具 · 候选状态");
  await a.press("确认回传本次结果");
  await a.waitFor("确认采用 1 份资料");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("候选身世")).toBe(false);
  await a.press("确认采用 1 份资料");
  await a.waitFor("本书工具 · 确认保存作品资料");
  await a.wait(490);
  const copy = decode(a.storage()["library.v1"]!).books[0];
  expect(copy.cards.length).toBe(1);
  expect(copy.cards[0].title).toBe("白露");
  expect(copy.runs[1].applied).toBe(false);
  expect(a.requests().length).toBe(2);
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests()[2].body!.includes("候选身世")).toBe(false);
});
test("空章准备先确认本会话资料，重读后再给写作位置", async () => {
  const a = await start(fixture(), [
    call("prepare_writing", { target: "chapter", chapterId: "1" }),
    call("prepare_writing", { target: "chapter", chapterId: "1" }),
    call(),
  ]);
  await a.waitFor("确认采用 2 份资料");
  await a.press("确认采用 2 份资料");
  await a.waitFor("本书工具 · 准备写作");
  await a.press("确认回传本次结果");
  await a.waitFor(
    '2 / 12 · prepare_writing {"target":"chapter","chapterId":"1"}',
  );
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests()[1].body!.includes("materials_saved")).toBe(true);
  expect(a.requests()[2].body!.includes("第1章")).toBe(true);
  await a.wait(480);
  expect(decode(a.storage()["library.v1"]!).books[0].cards.length).toBe(2);
});
test("准备取消后保持候选和原书不变", async () => {
  const a = await start(fixture(), [
    call("prepare_writing", { target: "batch" }),
  ]);
  await a.waitFor("取消本次采用");
  await a.press("取消本次采用");
  await a.wait(490);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.cards.length).toBe(0);
  expect(b.runs.length).toBe(2);
  expect(a.requests().length).toBe(1);
});
test("新书单独确认后切换作品，未将当前输入发给新书", async () => {
  const data = initial(),
    b = data.books[0],
    creation = parseCreationDraft({
      entity: "book",
      fields: { title: "落潮" },
    });
  b.runs.push({
    time: 13,
    task: "写作对话",
    inputTokens: 0,
    outputTokens: 0,
    model: "fixture",
    turn: { thread: "1", question: "开书", creation },
    output: "待决定",
    applied: false,
  });
  const a = await start(data, [call("confirm_materials", {})]);
  await a.waitFor("创建新书并切换");
  await a.press("创建新书并切换");
  await a.waitFor("已创建《落潮》，现在可以为新书写作");
  await a.wait(470);
  const lib = decode(a.storage()["library.v1"]!);
  expect(lib.books[lib.index].name).toBe("落潮");
  expect(a.requests().length).toBe(1);
});
test("多卷未指定目标时由作者选卷，确认后沿用所选卷继续准备", async () => {
  const data = initial();
  data.books[0].volumeNames = ["第一卷", "渔火"];
  const a = await start(data, [
    call("prepare_writing", {}),
    call("prepare_writing", { volumeId: "2" }),
    call(),
  ]);
  await a.waitFor("新章节放在哪一卷？");
  await a.press("渔火 · 0 章");
  await a.waitFor("已选分卷，确认后回传");
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  await a.waitFor('2 / 12 · prepare_writing {"volumeId":"2"}');
  await a.press("确认回传本次结果");
  await a.waitFor("回答已加入本书对话");
  expect(a.requests()[1].body!.includes("volume_selected")).toBe(true);
  expect(a.requests()[2].body!.includes("渔火")).toBe(true);
});
