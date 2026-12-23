import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { materialReferences } from "../../src/core/materials";
const options = { width: 1000, height: 780, platform: "macos" as const };
const url = "POST http://127.0.0.1:11434/api/chat";
function call(name: string, args: unknown) {
  return {
    body: {
      done: true,
      message: {
        role: "assistant",
        content: "",
        tool_calls: [{ function: { name, arguments: args } }],
      },
    },
  };
}
async function fixture(edit = false) {
  const data = initial(),
    b = data.books[0];
  b.cards.push(
    { kind: "大纲", title: "港口", content: "旧纲", removed: false },
    { kind: "设定", title: "废稿", content: "不可回传", removed: true },
  );
  const id = JSON.parse(materialReferences(b, b.cards)).outlineNodes[0].id;
  const raw = JSON.stringify(data);
  const replies = edit
    ? [
        call("read_references", {}),
        call("save_outline_draft", {
          outlineId: id,
          title: "港口",
          content: "新纲",
        }),
      ]
    : [
        call("save_creation_draft", {
          entity: "character",
          fields: { name: "苏", role: "主角", aliases: ["舟，舟"] },
        }),
      ];
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [url]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", edit ? "改一处大纲" : "创建人物苏");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  if (edit) {
    await a.waitFor("本书工具 · 读取资料");
    expect(a.requests().length).toBe(1);
    expect(a.requests()[0].body!.includes("旧纲")).toBe(false);
    await a.press("确认回传本次结果");
  }
  await a.waitFor("采用资料候选");
  if (edit) {
    expect(a.requests().length).toBe(2);
    expect(a.requests()[1].body!.includes("旧纲")).toBe(true);
    expect(a.requests()[1].body!.includes("不可回传")).toBe(false);
  }
  await a.wait(500);
  const owner = decode(a.storage()["library.v1"]!).books[0];
  expect(owner.cards.length).toBe(2);
  expect(owner.cards[0].content).toBe("旧纲");
  expect(owner.runs[0].applied).toBe(false);
  return a;
}
test("新人物重启后可编辑预览，确认前不写资料，确认后保留含逗号别名", async () => {
  const prior = await fixture();
  const a = await open("../../App.tsx", { ...options, storage: prior.storage() });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("编辑资料候选");
  await a.type("id:material-name", "晓");
  await a.press("预览资料");
  await a.waitFor("确认保存资料");
  expect(decode(a.storage()["library.v1"]!).books[0].cards.length).toBe(2);
  await a.press("确认保存资料");
  await a.waitFor("已采用人物 · 苏晓");
  await a.wait(510);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.cards.length).toBe(3);
  expect(b.cards[2].title).toBe("苏晓");
  expect(b.cards[2].character!.aliases![0]).toBe("舟，舟");
  expect(b.runs[0].applied).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("读取本书大纲后提议修改，搁置保留原稿并持久化", async () => {
  const a = await fixture(true);
  await a.press("搁置资料候选");
  await a.waitFor("已搁置大纲 · 港口");
  await a.wait(510);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.cards[0].content).toBe("旧纲");
  expect(b.runs[0].turn!.material!.declined).toBe(true);
  expect(b.runs[0].applied).toBe(false);
});
