import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { providers, remoteCode, remoteTarget } from "../src/core/providers.ts";
import { validModel } from "../src/core/modelProfiles.ts";
import { inference } from "../src/services/transport.ts";
import { root } from "../src/services/compatible.ts";
const endpoint = root + "/v1/chat/completions";
const signal = new AbortController().signal;

test("云端预设只认固定 HTTPS 地址，每次发送的正文与预览完全相同", async () => {
  const hosts = JSON.parse(readFileSync("nsh.json", "utf8")).capabilities
    .network.hosts;
  assert.equal(providers.filter((p) => p.id !== "claude").length, 11);
  for (const provider of providers) {
    const code = remoteCode(provider, "org/model-7b");
    assert(validModel(code));
    const target = remoteTarget(code);
    assert(hosts.includes(new URL(target.url).host));
    assert.equal(new URL(target.url).protocol, "https:");
    let approved;
    const route = inference(
      code,
      {
        authorize: async (name, body) => {
          assert.equal(name, code);
          approved = body;
          return "synthetic";
        },
      },
      async (url, opts) => {
        assert.equal(url, target.url);
        assert.equal(opts.body, approved);
        assert.equal(opts.redirect, "error");
        if (provider.id === "claude") {
          assert.equal(url, "https://api.anthropic.com/v1/messages");
          assert.equal(opts.headers["x-api-key"], "synthetic");
          assert.equal(opts.headers["anthropic-version"], "2023-06-01");
          assert.equal(opts.headers.Authorization, undefined);
        } else {
          assert.ok(url.endsWith("/chat/completions"));
          assert.equal(opts.headers.Authorization, "Bearer synthetic");
          assert.equal(opts.headers["x-api-key"], undefined);
        }
        return new Response("ok");
      },
    );
    assert.equal(route.model, "[v1] org/model-7b");
    await route.post(
      endpoint,
      JSON.stringify({
        model: "org/model-7b",
        messages: [{ role: "user", content: "合成请求" }],
        stream: false,
      }),
      signal,
    );
  }
});

test("未知主机、伪造模型、未确认和已取消请求都不会发送；本机请求无云端密钥", async () => {
  let count = 0;
  const mock = async (url, opts) => {
    count++;
    assert.equal(url, endpoint);
    assert(!Object.hasOwn(opts.headers, "Authorization"));
    return new Response("ok");
  };
  for (const code of [
    "[远程:unknown] x",
    "[远程:deepseek] https://example.com",
    "[远程:deepseek] x\na",
    "[v1] [远程:deepseek] a",
  ])
    assert.equal(validModel(code), false);
  const code = remoteCode(providers[0], "x");
  assert.throws(() => inference(code, {}, mock));
  for (const approve of [
    async () => {
      throw Error();
    },
    async () => "bad\nvalue",
    async () => "",
  ]) {
    await assert.rejects(
      inference(code, { authorize: approve }, mock).post(
        endpoint,
        "{}",
        signal,
      ),
    );
  }
  const abort = new AbortController();
  await assert.rejects(
    inference(
      code,
      {
        authorize: async () => {
          abort.abort();
          return "unused";
        },
      },
      mock,
    ).post(endpoint, "{}", abort.signal),
  );
  assert.equal(count, 0);
  await inference(
    "[v1] local",
    {
      authorize: async () => {
        throw Error();
      },
    },
    mock,
  ).post(endpoint, "{}", signal);
  assert.equal(count, 1);
});
