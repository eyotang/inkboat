import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const gen = "POST http://127.0.0.1:11434/api/generate",
  chat = "POST http://127.0.0.1:11434/api/chat";
const opts = { width: 756, height: 620, platform: "macos" as const };
const response = { done: true, response: "灯塔的门开了。" };
const plan = { steps: [{ goal: "靠岸" }, { goal: "调查灯塔" }] };
const call = (name: string, args: object = {}) => ({
  done: true,
  message: {
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
async function queue() {
  const a = await open("../../App.tsx", {
    ...opts,
    network: { [gen]: { body: response } },
  });
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.press("制定连写计划");
  return a;
}
test("确认目标前不增章，断点保存，采纳后才请求下一章，重启不重发", async () => {
  const a = await queue();
  await a.type("id:batchGoals", "靠岸\n进入灯塔");
  await a.press("预览连写计划");
  await a.waitFor("按计划生成首章");
  expect(a.requests().length).toBe(0);
  await a.press("按计划生成首章");
  await a.waitFor("采纳并生成下一章");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("靠岸")).toBe(true);
  expect(a.requests()[0].body!.includes("进入灯塔")).toBe(false);
  await a.wait(440);
  const old = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(old.chapters.length).toBe(2);
  expect(old.chapters[0].body).toBe("");
  expect(old.chapters[1].step.goal).toBe("进入灯塔");
  const b = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: { [gen]: { body: { done: true, response: "塔内一片漆黑。" } } },
  });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.type("id:agentModel", "fixture");
  expect(b.requests().length).toBe(0);
  await b.press("采纳并生成下一章");
  await b.waitFor("塔内一片漆黑。");
  expect(b.requests().length).toBe(1);
  expect(b.requests()[0].body!.includes("进入灯塔")).toBe(true);
  expect(b.requests()[0].body!.includes("灯塔的门开了")).toBe(false);
  await b.press("采纳至对应空章");
  await b.wait(450);
  const chapters = JSON.parse(b.storage()["library.v1"]).books[0].chapters;
  expect(chapters[0].body).toBe("灯塔的门开了。");
  expect(chapters[1].body).toBe("塔内一片漆黑。");
  expect(chapters.every((c: any) => !c.step)).toBe(true);
});
test("Agent 读取目录后提供计划，可改目标，改完必须重看，取消不创建章节", async () => {
  const replies = [call("list_chapters"), call("run_batch", plan)];
  const a = await open("../../App.tsx", {
    ...opts,
    network: { [chat]: () => ({ body: replies.shift() }) },
  });
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "计划连写两章");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("编辑这份连写计划");
  await a.press("编辑这份连写计划");
  expect(a.value("id:batchGoals")).toBe("靠岸\n调查灯塔");
  await a.press("预览连写计划");
  await a.waitFor("按计划生成首章");
  await a.type("id:batchGoals", "改走水路");
  expect(a.shows("按计划生成首章")).toBe(false);
  await a.press("取消连写计划");
  await a.wait(450);
  const book = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(book.chapters.length).toBe(1);
  expect(book.chapters[0].step).toBe(null);
  expect(a.requests().length).toBe(2);
});
test("拒绝二十一章或超长目标", async () => {
  const a = await queue();
  await a.type("id:batchGoals", Array(21).fill("目标").join("\n"));
  await a.press("预览连写计划");
  expect(a.shows("按计划生成首章")).toBe(false);
  await a.type("id:batchGoals", "风".repeat(201));
  await a.press("预览连写计划");
  expect(a.shows("按计划生成首章")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("仅明确选择时携带上章末尾，后续章节不继承", async () => {
  const a = await queue();
  await a.type("id:batchGoals", "靠岸\n开门\n回家");
  await a.press("预览连写计划");
  await a.press("按计划生成首章");
  await a.waitFor("采纳并生成下一章");
  await a.press("带入本章末尾 · 最多 600 字");
  await a.press("采纳并带入末尾生成下一章");
  await a.waitFor("采纳并生成下一章");
  expect(a.requests()[1].body!.includes("灯塔的门开了")).toBe(true);
  await a.press("采纳并生成下一章");
  await a.waitFor("采纳至对应空章");
  expect(a.requests()[2].body!.includes("灯塔的门开了")).toBe(false);
});
test("有稿或前卷空章都不复用，只接到最后一卷", async () => {
  const data = initial();
  const book = data.books[0];
  book.chapters[0].body = "原书正文";
  book.volumeNames = ["第一卷", "第二卷"];
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [gen]: { error: "offline" } },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.press("制定连写计划");
  await a.type("id:batchGoals", "出航");
  await a.press("预览连写计划");
  await a.press("按计划生成首章");
  await a.waitFor("生成失败，检查模型后可从断点重试");
  await a.wait(360);
  const cs = JSON.parse(a.storage()["library.v1"]).books[0].chapters;
  expect(cs[0].body).toBe("原书正文");
  expect(cs[1].volume).toBe("第二卷");
  expect(cs[1].step.goal).toBe("出航");
  expect(a.requests()[0].body!.includes("原书正文")).toBe(false);
});
