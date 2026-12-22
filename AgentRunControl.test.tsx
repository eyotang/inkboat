import { expect, open, test } from "nsh/test";
import { decode, initial } from "./src/core/library";

const chat = "POST http://127.0.0.1:11434/api/chat";
const picture = "POST http://127.0.0.1:7860/sdapi/v1/txt2img";
const image =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const resume = "id:resumeAgentWork";
const coverReply = "封面已生成，满意后请手动采用。";
const call = (name: string, args: object = {}) => ({
  done: true,
  message: {
    role: "assistant",
    content: "",
    tool_calls: [{ function: { name, arguments: args } }],
  },
});
const reply = (content: string) => ({
  done: true,
  message: { role: "assistant", content },
});
type App = Awaited<ReturnType<typeof open>>;
async function desk(replies: object[]) {
  const data = initial();
  data.books[0].name = "渡口";
  const raw = JSON.stringify(data);
  // Tests advance the app clock to return the image after the author's
  // decision, independent of how quickly the host can render the dialog.
  const a = await open("./tests/AgentCoverHarness.tsx", {
    width: 1216,
    height: 830,
    platform: "macos",
    clock: {},
    modules: {
      nsh: {
        "Image.getSize": () => ({ width: 768, height: 1024 }),
        "Image.prefetch": () => true,
      },
    },
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      [chat]: () => ({ body: replies.shift() }),
      [picture]: {
        body: '{"images":[',
        parts: [{ body: JSON.stringify(image) + "]}", delay: 30000 }],
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  return a;
}
async function send(a: App, question: string) {
  await a.type("id:studioQuestion", question);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
}
async function saved(a: App) {
  await a.wait(500);
  await a.waitFor("已保存");
  return decode(a.storage()["library.v1"]!).books[0];
}
async function reviewControl(action: "pause" | "end") {
  const a = await desk([
    call("read_book"),
    call("make_cover", { prompt: "一盏夜灯落在船头", summary: "月光下的旧港" }),
    call("control_session", { action }),
    ...(action === "end" ? [reply("新一阶段先核对角色。")] : []),
    reply(coverReply),
  ]);
  await send(a, "生成渡口封面");
  await a.waitFor("本书工具 · 作品信息");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成本书封面");
  await a.press("确认生成本书封面");
  await a.waitFor("完成后自动让 Agent 接着说");
  const source = (await saved(a)).agentCovers![0];
  expect(source.status).toBe("running");
  await send(a, action === "pause" ? "我要暂停工作" : "结束本阶段");
  const button = action === "pause" ? "确认暂停" : "确认结束本阶段";
  await a.waitFor(button);
  expect(a.shows(resume)).toBe(false);
  expect((await saved(a)).runs.length).toBe(1);
  return { a, source, button };
}
async function cover(action: "pause" | "end") {
  const { a, source, button } = await reviewControl(action);
  await a.press(button);
  await a.waitFor(action === "pause" ? "已暂停本轮写作" : "已结束本轮写作");
  const confirmed = await saved(a);
  expect(confirmed.runs[0].turn?.thread).toBe(source.thread);
  expect(confirmed.runs[0].turn?.paused).toBe(action === "pause");
  expect(confirmed.agentCovers![0].status).toBe("running");
  expect(a.shows(resume)).toBe(action === "pause");
  await a.clock!.fastForward(30100);
  await a.waitFor("预览并采用");
  const owner = await saved(a);
  expect(owner.coverOverride).toBe(null);
  expect(owner.agentCovers![0].imageUrl).toBe("data:image/png;base64," + image);
  expect(owner.agentCovers![0].continuedAt).toBe(undefined);
  expect(a.requests().length).toBe(4);
  return { a, source };
}
async function assertContinued(a: App, id: string, requests: number) {
  await a.waitFor(coverReply);
  const owner = await saved(a);
  expect(!!owner.agentCovers![0].continuedAt).toBe(true);
  expect(owner.runs.filter((r) => r.turn?.event?.taskId === id).length).toBe(1);
  expect(owner.runs[0].turn?.event?.kind).toBe("cover_completed");
  expect(owner.coverOverride).toBe(null);
  expect(a.shows(resume)).toBe(false);
  expect(a.shows("让 Agent 接着说")).toBe(false);
  expect(a.requests().length).toBe(requests);
  expect(a.requests().some((r) => r.body?.includes(image))).toBe(false);
}
test("作者取消暂停请求不影响同会话已确认的封面任务", async () => {
  const { a, source } = await reviewControl("pause");
  await a.press("取消工具对话");
  await a.clear("id:studioQuestion");
  expect(a.shows(resume)).toBe(false);
  await a.clock!.fastForward(30100);
  await assertContinued(a, source.id, 5);
  expect((await saved(a)).runs.length).toBe(2);
});
test("暂停后完成的封面等待原会话继续，切回并恢复只接说一次", async () => {
  const { a, source } = await cover("pause");
  await a.waitFor(resume);
  await a.press("新对话");
  expect(a.shows(resume)).toBe(false);
  expect(a.shows("预览并采用")).toBe(false);
  await a.press("id:agentThread-" + source.thread);
  await a.waitFor(resume);
  expect(a.requests().length).toBe(4);
  await a.press(resume);
  await assertContinued(a, source.id, 5);
  await a.press("新对话");
  await a.press("id:agentThread-" + source.thread);
  await a.waitFor("预览并采用");
  await assertContinued(a, source.id, 5);
});
test("结束本阶段后发出新输入不恢复旧封面，仍可单独要求接说", async () => {
  const { a, source } = await cover("end");
  expect(a.shows(resume)).toBe(false);
  await a.waitFor("让 Agent 接着说");
  await send(a, "开始下一阶段");
  await a.waitFor("新一阶段先核对角色。");
  const owner = await saved(a);
  expect(owner.agentCovers![0].continuedAt).toBe(undefined);
  expect(owner.runs[0].turn?.thread).toBe(source.thread);
  expect(a.requests().length).toBe(5);
  expect(a.shows(resume)).toBe(false);
  await a.press("让 Agent 接着说");
  await assertContinued(a, source.id, 6);
});

test("暂停再继续保留连写的待采用正文，作者确认前不重写、不推进", async () => {
  const directory = call("read_book", { view: "chapters" });
  const text = "海雾散去，桅杆上最后一盏灯熄灭了。";
  const end = "本章已经采用，可继续核对人物。";
  const a = await desk([
    directory,
    call("run_batch", { scope: "旧港篇", steps: [{ goal: "靠岸" }] }),
    directory,
    call("prepare_writing", { target: "chapter", chapterId: "1" }),
    call("write_prose", {
      chapterId: "1",
      plan: { summary: "旧港重逢", beats: ["靠岸"] },
    }),
    reply(text),
    call("control_session", { action: "pause" }),
    reply(end),
  ]);
  await send(a, "按旧港篇的目标连写");
  await a.waitFor("本书工具 · 章节目录");
  await a.press("确认回传本次结果");
  await a.waitFor("按此计划批量写作");
  await a.press("按此计划批量写作");
  await a.waitFor("确认批量写作");
  await a.press("确认批量写作");
  await a.waitFor("查看待采用候选");
  const prior = await saved(a);
  const task = prior.agentBatches![0];
  expect(task.waitingReason).toBe("review");
  expect(prior.chapters[0].body).toBe("");
  expect(prior.runs[0].output).toBe(text);
  await send(a, "暂停当前工作");
  await a.waitFor("确认暂停");
  expect((await saved(a)).agentBatches![0].waitingReason).toBe("review");
  await a.press("确认暂停");
  await a.waitFor("已暂停本轮写作");
  const paused = (await saved(a)).agentBatches![0];
  expect(paused.status).toBe("paused");
  expect(paused.steps[0].draftId).toBe(task.steps[0].draftId);
  expect(a.requests().length).toBe(7);
  await a.press(resume);
  await a.waitFor("查看待采用候选");
  const resumed = await saved(a);
  expect(resumed.agentBatches![0].waitingReason).toBe("review");
  expect(resumed.agentBatches![0].steps[0].draftId).toBe(task.steps[0].draftId);
  expect(resumed.chapters[0].body).toBe("");
  expect(a.shows(resume)).toBe(false);
  expect(a.requests().length).toBe(7);
  await a.press("查看待采用候选");
  await a.press("对照原文");
  await a.press("确认采用候选正文");
  await a.waitFor(end);
  const done = await saved(a);
  expect(done.chapters[0].body).toBe(text);
  expect(done.agentBatches![0].status).toBe("completed");
  expect(a.requests().length).toBe(8);
});
