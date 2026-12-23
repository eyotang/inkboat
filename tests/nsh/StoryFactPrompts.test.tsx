import { open, test, expect } from "nsh/test";
import { book, chapter, initial, decode } from "../../src/core/library";

const endpoint = "POST http://127.0.0.1:11434/api/generate";
function fixture(model = "fixture") {
  const data = initial();
  data.promptEdits = {
    "story-facts.system": { text: "港口故事整理员", temperature: 0 },
    "story-facts.task": { text: "只记船的动向" },
  };
  const owner = data.books[0];
  owner.notes = "不发送设定";
  owner.chapters[0].body = "夜航船开走了。";
  owner.chapters.push({ ...chapter(2), body: "次日风停。" });
  const other = book(2);
  other.localBookId = 2;
  other.chapters[0].body = "另一部书的风浪。";
  data.books.push(other);
  return {
    "library.v1": JSON.stringify(data),
    "model.local.remembered": model,
  };
}

async function launch(model?: string) {
  const a = await open("../../App.tsx", {
    platform: "macos" as const,
    width: 1216,
    height: 780,
    storage: fixture(model),
    network: {
      [endpoint]: {
        body: {
          done: true,
          response: JSON.stringify({
            facts: [
              { kind: "event", text: "夜航船离港", quote: "夜航船开走了" },
            ],
          }),
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("故事状态");
  await a.press("全书补记");
  await a.press("核对本章请求");
  return a;
}
test("全书补记展示实际模板与零温度；每次只发当前章，跨章引文拒绝写入", async () => {
  const a = await launch();
  const preview = a.texts().find((x) => x.includes("港口故事整理员"));
  expect(preview?.includes("只记船的动向")).toBe(true);
  expect(a.texts().some((s) => s.includes("温度 0"))).toBe(true);
  expect(a.requests().length).toBe(0);
  await a.press("开始整理");
  await a.waitFor("继续整理");
  await a.wait(420);
  const sent = a.requests().map((r) => JSON.parse(r.body!));
  expect(sent.length).toBe(2);
  expect(sent[0].prompt).toBe(preview);
  expect(sent[0].options.temperature).toBe(0);
  expect(sent[1].options.temperature).toBe(0);
  expect(sent[0].prompt.includes("次日风停")).toBe(false);
  expect(sent[1].prompt.includes("夜航船开走了")).toBe(false);
  expect(sent.every((x) => !/不发送设定|另一部书/.test(x.prompt))).toBe(true);
  const [one, two] = decode(a.storage()["library.v1"]).books[0].chapters;
  expect(one.storyPage === undefined).toBe(true);
  expect(one.proposedPage?.text.summary).toBe("夜航船离港");
  expect(two.proposedPage === undefined).toBe(true);
  expect(two.body).toBe("次日风停。");
});

test("自定义整理模板保留云端逐章确认，取消后不发送或落候选", async () => {
  const a = await launch("[远程:claude] fixture");
  await a.press("开始整理");
  await a.waitFor("核对云端请求 · Claude");
  await a.press("取消请求");
  await a.waitFor("继续整理");
  expect(a.requests().length).toBe(0);
  const chapters = decode(a.storage()["library.v1"]).books[0].chapters;
  expect(chapters.every((c) => !c.proposedPage && !c.storyPage)).toBe(true);
});
