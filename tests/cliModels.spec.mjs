import test from "node:test";
import assert from "node:assert/strict";
import { runLocal } from "../src/services/workflow.ts";
import { streamLocal } from "../src/services/stream.ts";
import { toolChat } from "../src/services/toolChat.ts";
import { cliRequest, cliTarget, cliGroups } from "../src/core/cliModels.ts";
import { remoteListTarget, remoteTarget } from "../src/core/providers.ts";
import { imageTarget } from "../src/core/imageModels.ts";
import { remotePayload } from "../src/services/modelPayload.ts";
const code = "[远程:codexcli] gpt-test";
test("CLI 只走原生桥，不借用 HTTP、图片或供应商密钥", async () => {
  assert.equal(remoteTarget(code), undefined);
  assert.equal(remoteListTarget(code), undefined);
  assert.equal(imageTarget(code), undefined);
  assert.equal(cliTarget("[远程:codexcli] --model"), undefined);
  assert.throws(() => cliGroups([]));
  let calls = 0;
  const cli = async () => {
    calls++;
    return "完成";
  };
  await assert.rejects(runLocal(code, "稿件", "自定义", { cli }));
  await assert.rejects(
    runLocal(code, "稿件", "自定义", {
      cli,
      authorize: async () => {
        throw Error("取消");
      },
    }),
  );
  assert.equal(calls, 0);
  let approved;
  const config = {
    authorize: async (id, body) => {
      assert.equal(id, code);
      approved = JSON.parse(body).prompt;
      return "";
    },
    cli: async (prompt) => {
      assert.equal(approved, prompt);
      return "完成";
    },
  };
  assert.equal((await runLocal(code, "稿件", "自定义", config)).output, "完成");
  const abort = new AbortController();
  const parts = [];
  await streamLocal(code, "稿件", (v) => parts.push(v), abort.signal, config);
  assert.deepEqual(parts, ["完成"]);
  await assert.rejects(
    toolChat(code, "稿件", [], abort.signal, {
      ...config,
      cli: async () => '{"inkboat_tool":"shell","arguments":{}}',
    }),
    /未知书库工具/,
  );
});
test("取消发现时回收已启动的 CLI 管道", async () => {
  const ctrl = new AbortController();
  let stopped = 0;
  const bridge = {
    open: async () => {
      ctrl.abort();
      return 8;
    },
    read: async () => assert.fail(),
    stop: (id) => {
      stopped = id;
    },
  };
  await assert.rejects(cliRequest(bridge, ctrl.signal));
  assert.equal(stopped, 8);
});
test("Kimi 与智谱路由分开，K2.5 自动使用模型的采样参数", () => {
  const target = remoteTarget("[远程:kimi] kimi-k2.5");
  assert.equal(target.url, "https://api.moonshot.cn/v1/chat/completions");
  assert.equal(
    remoteListTarget("[远程:bigmodel] glm-5").url,
    "https://open.bigmodel.cn/api/paas/v4/models",
  );
  const data = JSON.parse(
    remotePayload(
      JSON.stringify({
        model: "kimi-k2.5",
        messages: [],
        temperature: 0.3,
        top_p: 0.2,
      }),
      target,
      {},
    ),
  );
  assert.deepEqual(data, { model: "kimi-k2.5", messages: [] });
});
