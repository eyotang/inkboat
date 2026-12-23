import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { parseCreationDraft, creationText } from "../../src/core/creationDraft";
import {
  materialText,
  pinMaterial,
  prepareMaterial,
} from "../../src/core/materials";
import { draftRef } from "../../src/core/drafts";
import { executeBookTool, parseCall } from "../../src/core/bookTools";
import type { Run } from "../../src/core/writing";

const options = {
  platform: "macos" as const,
  width: 1100,
  height: 800,
  clock: {},
};
const endpoint = "POST http://127.0.0.1:11434/api/chat";
function reply(name: string, args: object = {}) {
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
async function revise(character = false) {
  const data = initial(),
    owner = data.books[0];
  const run: Run = {
    time: 42,
    model: "模拟",
    task: "写作对话",
    applied: false,
    inputTokens: 1,
    outputTokens: 3,
    output: "",
    turn: { thread: "对话甲", question: "准备候选" },
  };
  const hidden = "这段备注不可外发";
  if (character) {
    owner.cards.push({
      kind: "角色",
      materialId: 21,
      title: "夏",
      content: "旧资料",
      character: { age: "20" },
      removed: false,
    });
    const call = parseCall("r", "read_references", {});
    const result = executeBookTool(owner, owner.cards, call);
    const material = prepareMaterial(
      owner,
      owner.cards,
      {
        entity: "character",
        targetId: "21",
        fields: { age: "22", background: hidden },
      },
      [{ call, result }],
    );
    pinMaterial(owner, owner.cards, material);
    run.turn!.material = material;
    run.output = materialText(material);
  } else {
    const creation = parseCreationDraft({
      entity: "book",
      fields: { title: "老码头", intro: hidden },
    });
    run.turn!.creation = creation;
    run.output = creationText(creation);
  }
  owner.runs.push(run);
  const raw = JSON.stringify(data),
    { draftId } = draftRef(owner, run)!;
  const replies = [
    reply("list_drafts"),
    ...(character
      ? [
          reply("read_references"),
          reply("save_draft", {
            kind: "entity",
            entity: "character",
            targetId: "21",
            draftId,
            draftRevision: 1,
            fields: { name: "夏遥", age: "27" },
          }),
        ]
      : [
          reply("save_creation_draft", {
            entity: "book",
            draftId,
            draftRevision: 1,
            fields: { title: "归航" },
          }),
        ]),
  ];
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [endpoint]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "请修改这份候选");
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 候选状态");
  expect(a.requests().length).toBe(1);
  await a.press("确认回传本次结果");
  if (character) {
    await a.waitFor("本书工具 · 读取资料");
    expect(a.requests().length).toBe(2);
    expect(a.requests()[1].body!.includes("旧资料")).toBe(false);
    await a.press("确认回传本次结果");
  }
  await a.waitFor("候选已更新，正式作品和资料未改动");
  expect(a.requests().some((r) => r.body!.includes(hidden))).toBe(false);
  expect(a.requests()[1].body!.includes(draftId)).toBe(true);
  expect(a.requests()[1].body!.includes("draftRevision")).toBe(true);
  await a.wait(530);
  const after = decode(a.storage()["library.v1"]!);
  const b = after.books[0];
  expect(after.books.length).toBe(1);
  expect(b.runs.length).toBe(1);
  expect(b.runs[0].applied).toBe(false);
  expect(b.runs[0].time).toBe(run.time);
  expect(draftRef(b, b.runs[0])!.draftId).toBe(draftId);
  expect(draftRef(b, b.runs[0])!.revision).toBe(2);
  return { a, b };
}
test("以同一编号更新人物资料，二次确认才写入原人物", async () => {
  const { a, b } = await revise(true);
  expect(b.cards[0].title).toBe("夏");
  expect(b.cards[0].character!.age).toBe("20");
  await a.waitFor("修改人物候选 · 夏遥");
  await a.press("采用资料候选");
  await a.press("确认保存资料");
  await a.waitFor("已采用人物 · 夏遥");
  await a.wait(520);
  const saved = decode(a.storage()["library.v1"]!).books[0];
  expect(saved.cards.length).toBe(1);
  expect(saved.cards[0].materialId).toBe(21);
  expect(saved.cards[0].title).toBe("夏遥");
  expect(saved.cards[0].character!.age).toBe("27");
  expect(saved.runs[0].turn!.material!.revision).toBe(2);
  expect(saved.runs[0].applied).toBe(true);
});
test("覆写新书候选后重启，创建时保留修订号和关联", async () => {
  const { a, b } = await revise();
  expect(b.runs[0].turn!.creation!.fields.title).toBe("归航");
  const reopened = await open("../../App.tsx", {
    ...options,
    storage: a.storage(),
  });
  await reopened.waitFor("已保存");
  await reopened.press("Agent 写作");
  await reopened.waitFor("归航");
  await reopened.press("采用新书候选");
  await reopened.press("确认创建并切换");
  await reopened.waitFor("已创建《归航》，现在可以为新书写作");
  await reopened.wait(520);
  const data = decode(reopened.storage()["library.v1"]!);
  expect(data.books.length).toBe(2);
  const saved = data.books[0].runs[0].turn!.creation!;
  expect(saved.revision).toBe(2);
  expect(saved.appliedBookId).toBe(data.books[1].localBookId);
  expect(reopened.requests().length).toBe(0);
});
