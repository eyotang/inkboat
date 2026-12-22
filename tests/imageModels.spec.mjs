import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  imageTarget,
  initialImages,
  readImageSettings,
  sdEndpoint,
  localImageEndpoint,
} from "../src/core/imageModels.ts";
import { generateImage, listImageModels } from "../src/services/image.ts";
import { generation } from "../src/services/compatible.ts";
import { claudeBody } from "../src/services/claude.ts";
const remote = "[远程:openai] mock-image";
const endpoint = "https://api.openai.com/v1/images/generations";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const jpeg = readFileSync(new URL("../assets/desk/ink.jpg", import.meta.url));
const options = {
  scene: "character",
  negativePrompt: "  水印  ",
  size: "768x1152",
  quality: "high",
};
const reply = () => Response.json({ data: [{ b64_json: png }] });
const accept = async () => "test-key";
test("图片模型只保存可用的地址预设、模型名和启用状态", () => {
  const baseline = initialImages();
  assert.deepEqual(readImageSettings(null), baseline);
  const row = { code: remote, name: "图", enabled: true };
  const settings = (p = row, chosen = remote) =>
    JSON.stringify({ profiles: baseline.profiles.concat(p), selected: chosen });
  assert.equal(readImageSettings(settings()).selected, remote);
  for (const value of [
    settings({ ...row, enabled: false }),
    settings({ ...row, apiKey: "secret" }),
    JSON.stringify({ ...baseline, apiKey: "secret" }),
    settings([row, row]),
    settings(row, "unknown"),
    "{}",
    "bad",
  ])
    assert.throws(() => readImageSettings(value));
  for (const code of [
    "[v1] https://a.example",
    "[远程:claude] img",
    "[远程:other] img",
    "[v1] ../x?foo",
    "sd-webui-1",
    "[v1] name-cloud",
    "[v1] bad\nid",
  ])
    assert.equal(imageTarget(code), undefined);
});
test("生图预览和发送的字节相同，模型参数不带书名、标题和风格", async () => {
  let auth, call;
  const url = await generateImage(
    remote,
    "  清晨  ",
    {
      ...options,
      style: "rpg",
      recordBook: { name: "秘密" },
      authorize: async (...args) => {
        auth = args;
        return "testing";
      },
    },
    async (...args) => {
      call = args;
      return reply();
    },
  );
  assert.equal(url, "data:image/png;base64," + png);
  assert.equal(call[0], endpoint);
  assert.equal(call[1].redirect, "error");
  assert.equal(call[1].headers.Authorization, "Bearer testing");
  assert.equal(auth[0], remote);
  assert.equal(auth[1], call[1].body);
  assert.equal(auth[3], "image");
  assert.deepEqual(JSON.parse(auth[1]), {
    model: "mock-image",
    prompt: "清晨\n画面中不要出现：水印",
    n: 1,
    response_format: "b64_json",
    size: "768x1152",
    quality: "high",
  });
});
test("SD 负面词独立，本机兼容接口合并描述，均不向云端申请密钥", async () => {
  const no = () => assert.fail("unexpected remote authorization");
  const result = await generateImage(
    "sd-webui",
    "河网",
    { scene: "world", negativePrompt: "霓虹", authorize: no },
    async (url, opts) => {
      const body = JSON.parse(opts.body);
      assert.equal(url, sdEndpoint);
      assert.equal(body.prompt, "河网");
      assert.equal(body.negative_prompt, "霓虹");
      assert.deepEqual([body.width, body.height], [1024, 768]);
      assert.equal(opts.headers.Authorization, undefined);
      return Response.json({ images: [jpeg.toString("base64")] });
    },
  );
  assert.equal(result, "data:image/jpeg;base64," + jpeg.toString("base64"));
  await generateImage(
    "[v1] local/test",
    "海",
    { scene: "character", authorize: no },
    async (url, opts) => {
      assert.equal(url, localImageEndpoint);
      assert.equal(opts.headers.Authorization, undefined);
      assert.deepEqual(JSON.parse(opts.body), {
        model: "local/test",
        prompt: "海",
        n: 1,
        response_format: "b64_json",
      });
      return reply();
    },
  );
});
test("拒绝、取消授权及无效凭据不会发送图片请求", async () => {
  const fail = () => assert.fail("unexpected HTTP request");
  const cancelled = new AbortController();
  await assert.rejects(generateImage(remote, "风", options, fail), /未授权/);
  await assert.rejects(
    generateImage(
      remote,
      "风",
      { ...options, authorize: async () => "\nbad" },
      fail,
    ),
    /API Key/,
  );
  await assert.rejects(
    generateImage(
      remote,
      "风",
      {
        ...options,
        signal: cancelled.signal,
        authorize: async () => {
          cancelled.abort();
          return "test";
        },
      },
      fail,
    ),
    { name: "AbortError" },
  );
  await assert.rejects(
    generateImage(
      "sd-webui",
      "风",
      { ...options, signal: cancelled.signal },
      fail,
    ),
    { name: "AbortError" },
  );
});
test("下载仅接受同源图片，禁用重定向，不转发鉴权", async () => {
  let n = 0;
  const host = "https://api.openai.com";
  const result = await generateImage(
    remote,
    "风",
    { ...options, authorize: accept },
    async (url, opts) => {
      n++;
      if (n === 1) return Response.json({ data: [{ url: host + "/abc" }] });
      assert.equal(url, host + "/abc");
      assert.equal(opts.method, "GET");
      assert.equal(opts.redirect, "error");
      assert.equal(opts.credentials, "omit");
      assert.equal(opts.headers, undefined);
      return new Response(jpeg, { headers: { "content-type": "image/jpeg" } });
    },
  );
  assert.equal(n, 2);
  assert.equal(result, "data:image/jpeg;base64," + jpeg.toString("base64"));
  for (const url of [
    "https://api.openai.com.example/result",
    "http://127.0.0.1:7860/admin",
    "https://user@api.openai.com/a",
    "file:///tmp/img",
    "blob:https://api.openai.com/123",
  ]) {
    let attempts = 0;
    await assert.rejects(
      generateImage(
        remote,
        "云",
        { ...options, authorize: accept },
        async () => {
          attempts++;
          return Response.json({ data: [{ url }] });
        },
      ),
    );
    assert.equal(attempts, 1);
  }
});
test("错误响应、伪造图片、延迟取消均不可作为预览", async () => {
  for (const reply of [
    { data: [{ b64_json: "AAAA" }] },
    { data: [{ b64_json: "data:image/svg+xml;base64,AAAA" }] },
    { error: { message: "private" } },
    { data: [] },
  ])
    await assert.rejects(
      generateImage(remote, "风", { ...options, authorize: accept }, async () =>
        Response.json(reply),
      ),
      (e) => !e.message.includes("private"),
    );
  const c = new AbortController();
  await assert.rejects(
    generateImage(
      remote,
      "风",
      { ...options, signal: c.signal, authorize: accept },
      async () => {
        c.abort();
        return reply();
      },
    ),
    { name: "AbortError" },
  );
});
test("模型列表验证只发 GET，排除重复、远程别名与异常项", async () => {
  const names = await listImageModels(
    remote,
    new AbortController().signal,
    async (code, body, signal, mode) => {
      assert.equal(mode, "imageModels");
      assert.deepEqual(JSON.parse(body), { method: "GET" });
      return "test";
    },
    async (url, opts) => {
      assert.equal(url, "https://api.openai.com/v1/models");
      assert.equal(opts.method, "GET");
      assert.equal(opts.body, undefined);
      return Response.json({
        data: [
          { id: "local" },
          { id: "local" },
          { id: "abc" },
          { id: "https://x" },
          { id: "cloud:xxx" },
          null,
        ],
      });
    },
  );
  assert.deepEqual(names, ["abc", "local"]);
});
test("取名器单独传系统指令，不改变其他请求的结构", () => {
  const plain = JSON.parse(generation("m", "问", false).body);
  assert.deepEqual(plain, { model: "m", stream: false, prompt: "问" });
  const local = JSON.parse(
    generation("m", "问", false, { temperature: 0.5 }, "系统").body,
  );
  assert.equal(local.system, "系统");
  const v1 = generation("[v1] fixture", "问", false, undefined, "系统");
  assert.deepEqual(JSON.parse(v1.body).messages, [
    { role: "system", content: "系统" },
    { role: "user", content: "问" },
  ]);
  const claude = JSON.parse(claudeBody(v1.body, "fixture"));
  assert.equal(claude.system, "系统");
  assert.deepEqual(claude.messages, [{ role: "user", content: "问" }]);
});
