import { open, expect, test } from "nsh/test";
import { initial, decode, book } from "../../src/core/library";
import { appendLibrary } from "../../src/core/identity";
const options = { width: 1140, height: 810, platform: "macos" as const };
const url = "POST http://127.0.0.1:11434/api/chat";
const fields = {
  title: "雾舟",
  intro: "凌晨的海上电台。",
  tags: ["悬疑", "船长，道尔"],
  perspective: "第三人称",
  platform: "番茄小说",
  voice: "冷静",
  audience: "女频",
};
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
async function propose() {
  const library = initial();
  library.books[0].name = "起点草稿";
  library.books[0].chapters[0].body = "原书正文保持";
  const alt = book(2);
  alt.localBookId = 2;
  alt.name = "北港";
  alt.notes = "北港的内部设定";
  library.books.push(alt);
  library.lastBookId = 2;
  const raw = JSON.stringify(library);
  const replies = [
    call("list_books", {}),
    call("save_creation_draft", { entity: "book", fields }),
  ];
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [url]: () => replies.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.press("开一本新书");
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 查看作品列表");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("北港")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("新书候选");
  expect(a.requests().length).toBe(2);
  expect(a.requests()[1].body!.includes("北港")).toBe(true);
  expect(a.requests()[1].body!.includes("内部设定")).toBe(false);
  expect(a.requests()[1].body!.includes("原书正文保持")).toBe(false);
  await a.wait(470);
  expect(decode(a.storage()["library.v1"]!).books.length).toBe(2);
  return a;
}
test("新书候选重开编辑，确认才建卷章并切书，追加备份后关联保留", async () => {
  const prior = await propose();
  const a = await open("../../App.tsx", { ...options, storage: prior.storage() });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("编辑新书候选");
  await a.type("id:creation-title", "回声");
  await a.press("预览新书资料");
  await a.press("取消创建");
  await a.waitFor("雾舟回声");
  expect(decode(a.storage()["library.v1"]!).books.length).toBe(2);
  await a.press("采用新书候选");
  await a.press("确认创建并切换");
  await a.waitFor("已创建《雾舟回声》，现在可以为新书写作");
  await a.wait(510);
  const library = decode(a.storage()["library.v1"]!);
  expect(library.books.length).toBe(3);
  const owner = library.books[0],
    created = library.books[2];
  expect(library.index).toBe(2);
  expect(created.name).toBe("雾舟回声");
  expect(created.profile?.tags.join("|")).toBe("悬疑|船长，道尔");
  expect(created.chapters[0].volume).toBe("第一卷");
  expect(created.chapters[0].title).toBe("第1章");
  expect(created.chapters[0].body).toBe("");
  expect(created.runs.length).toBe(0);
  expect(owner.chapters[0].body).toBe("原书正文保持");
  expect(owner.runs[0].applied).toBe(true);
  expect(owner.runs[0].turn!.creation!.appliedBookId).toBe(created.localBookId);
  const combined = initial();
  appendLibrary(combined, library);
  const merged = decode(JSON.stringify(combined));
  expect(merged.books[1].runs[0].turn!.creation!.appliedBookId).toBe(
    merged.books[3].localBookId,
  );
  expect(a.requests().length).toBe(0);
});
test("搁置新书保留原稿，候选内容不作后续对话正文", async () => {
  const a = await propose();
  await a.press("搁置新书候选");
  await a.waitFor("已搁置新书 · 雾舟");
  await a.wait(470);
  const saved = decode(a.storage()["library.v1"]!);
  expect(saved.books.length).toBe(2);
  expect(saved.books[0].runs[0].turn!.creation!.declined).toBe(true);
  await a.type("id:studioQuestion", "继续");
  await a.press("预览本书工具对话");
  expect(
    a
      .texts()
      .some((t) => t.includes("最近对话") && t.includes("凌晨的海上电台")),
  ).toBe(false);
  expect(a.requests().length).toBe(2);
});
