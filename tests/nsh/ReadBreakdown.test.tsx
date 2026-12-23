import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { chapterJob, addStudyAnswer } from "../../src/core/breakdown";
import { studyHash } from "../../src/exchange/breakdown";

const request = (args: object) => ({
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name: "read_breakdown", arguments: args } }],
  },
  done: true,
  done_reason: "stop",
});
const answer = {
  done: true,
  done_reason: "stop",
  message: { role: "assistant", content: "明白了，先写海浪。" },
};
const chapter = { projectId: "2", chapterNo: 1 };
const selection = {
  ...chapter,
  includeSource: true,
  paragraphFrom: 2,
  characterOffset: 2,
};
async function setup(...replies: object[]) {
  const data = initial();
  const b = book(2);
  b.localBookId = 2;
  b.name = "渡口参考书";
  b.studySource = true;
  b.notes = "不要回传设定";
  b.chapters[0].body = "前段不可见\n序幕钟声唤醒了渔夫。";
  addStudyAnswer(
    b,
    chapterJob(b, b.chapters[0], studyHash),
    {
      task: "拆解",
      model: "fixture",
      time: 1,
      inputTokens: 1,
      outputTokens: 2,
      applied: false,
      output: "",
    },
    JSON.stringify({ summary: "开场伏笔", score: 4 }),
  );
  const ordinary = book(3);
  ordinary.localBookId = 3;
  ordinary.name = "未登记的作品";
  ordinary.chapters[0].body = "私人正文不得回传";
  data.books.push(b, ordinary);
  const raw = JSON.stringify(data);
  const app = await open("../../App.tsx", {
    width: 848,
    height: 600,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      "POST http://127.0.0.1:11434/api/chat": () => ({ body: replies.shift() }),
    },
  });
  await app.waitFor("已保存");
  await app.press("模型管理");
  await app.press("id:models-more");
  await app.type("id:localModel", "fixture");
  await app.press("书架");
  await app.press("Agent 写作");
  await app.type("id:studioQuestion", "看拆书项目第一章的分析与第二段选段");
  await app.press("预览本书工具对话");
  expect(app.requests().length).toBe(0);
  await app.press("确认请求工具对话");
  return app;
}

test("拆书查询展示已核验的章节卡，续读原文需再次核对，回传仅含所选内容", async () => {
  const app = await setup(request(chapter), request(selection), answer);
  await app.waitFor("本书工具 · 读取拆书资料");
  expect(app.texts().join("").includes("开场伏笔")).toBe(true);
  expect(app.requests().length).toBe(1);
  expect(app.requests()[0].body!.includes("开场伏笔")).toBe(false);
  expect(app.texts().join("").includes("钟声唤醒")).toBe(false);
  await app.press("确认回传本次结果");
  await app.waitFor("确认回传本次结果");
  expect(app.texts().join("").includes("钟声唤醒了渔夫")).toBe(true);
  expect(app.requests().length).toBe(2);
  expect(app.requests()[1].body!.includes("开场伏笔")).toBe(true);
  expect(app.requests()[1].body!.includes("钟声唤醒")).toBe(false);
  await app.press("确认回传本次结果");
  await app.waitFor("明白了，先写海浪。");
  expect(app.requests().length).toBe(3);
  const final = app.requests()[2].body!;
  expect(final.includes("钟声唤醒了渔夫")).toBe(true);
  expect(
    /前段不可见|序幕钟声|不要回传设定|未登记的作品|私人正文/.test(final),
  ).toBe(false);
  await app.wait(350);
  const books = JSON.parse(app.storage()["library.v1"]).books;
  expect(books[1].runs.length).toBe(1);
  expect(books[0].runs[0].output).toBe(answer.message.content);
  expect(JSON.stringify(books[0].runs).includes("钟声唤醒")).toBe(false);
});

test("取消拆书选段预览后原文不回传，不生成历史", async () => {
  const app = await setup(request(selection), answer);
  await app.waitFor("确认回传本次结果");
  expect(app.texts().join("").includes("钟声唤醒了渔夫")).toBe(true);
  await app.press("取消工具对话");
  await app.wait(300);
  expect(app.requests().length).toBe(1);
  expect(app.requests()[0].body!.includes("钟声唤醒")).toBe(false);
  expect(JSON.parse(app.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
test("模型传入普通书稿 ID 不会触发回传", async () => {
  const app = await setup(
    request({ ...selection, projectId: "3", paragraphFrom: 1 }),
    answer,
  );
  await app.waitFor("工具对话未完成，未写入历史");
  expect(app.requests().length).toBe(1);
  expect(app.shows("确认回传本次结果")).toBe(false);
  expect(app.texts().join("").includes("私人正文")).toBe(false);
});
