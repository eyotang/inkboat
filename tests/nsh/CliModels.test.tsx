import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const options = {
  width: 1320,
  height: 875,
  platform: "macos" as const,
  network: {},
  storage: { "library.v1": JSON.stringify(initial()) },
};
test("模型管理区分 CLI 来源、隐藏无效项并允许指定默认模型", async () => {
  const a = await open("./CliProbe.tsx", options);
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-cli");
  await a.waitFor("已发现 2 个 CLI 模型");
  await a.press("id:models-default-text_assist");
  await a.waitFor("gpt-fixture · Cursor CLI");
  await a.press("gpt-fixture · Codex CLI");
  await a.waitFor("默认模型已更新");
  const b = await open("./CliProbe.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("模型管理");
  await b.waitFor("gpt-fixture · Codex CLI");
  expect(a.requests().length).toBe(0);
});
test("Agent 从 CLI 入口发现模型，确认后使用本机登录态，无需额外密钥", async () => {
  const a = await open("./CliProbe.tsx", options);
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("切换对话模型");
  await a.press("CLI 模型");
  await a.waitFor("gpt-fixture · Cursor CLI");
  await a.press("gpt-fixture · Codex CLI");
  await a.type("id:studioQuestion", "先帮我确认开场");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("确认发送这一次");
  expect(a.shows("id:remoteKey")).toBe(false);
  await a.press("确认发送这一次");
  await a.waitFor("海边开场。");
  expect(a.requests().length).toBe(0);
});

async function batch(bodies: string[]) {
  const data = initial();
  delete data.starterId;
  const book = data.books[0];
  book.chapters = bodies.map((body, i) => ({
    ...book.chapters[0], title: "样本" + (i + 1), body: "拆书样本" + body,
  }));
  const a = await open("./CliProbe.tsx", {
    ...options, storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-cli");
  await a.waitFor("已发现 2 个 CLI 模型");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("切换拆书模型");
  await a.press("id:study-option-[远程:codexcli] gpt-fixture");
  await a.press("id:studyBatch");
  await a.waitFor("确认拆解");
  await a.press("确认拆解");
  return a;
}

test("CLI 批量拆解只核对一次，排队和等待状态随章节推进", async () => {
  const a = await batch(["渡口", "灯塔"]);
  await a.waitFor("第 1 章 · 等待 Codex CLI 返回 · 1 章排队");
  await a.waitFor("第 2 章 · 等待 Codex CLI 返回 · 0 章排队");
  await a.waitFor("2 / 2 章 · 100%");
  await a.waitFor("已保存 2 份拆解结果");
  expect(a.shows("确认发送这一次")).toBe(false);
  await a.press("重新拆解");
  await a.waitFor("确认拆解");
  expect(a.requests().length).toBe(0);
});

test("CLI 超时停止排队，保留已保存的拆解结果", async () => {
  const a = await batch(["渡口", "超时样本", "灯塔"]);
  await a.waitFor("第 2 章 · 等待 Codex CLI 返回 · 1 章排队");
  await a.waitFor("已完成 1 / 3 · Codex CLI 等待超过 5 分钟，请检查连接后重试");
  expect(a.shows("1 / 3 章 · 33.3%")).toBe(true);
  expect(a.shows("停止拆解")).toBe(false);
  expect(a.shows("确认发送这一次")).toBe(false);
});
