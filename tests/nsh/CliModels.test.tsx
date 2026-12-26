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
