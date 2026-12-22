import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  audioControls,
  defaultSpeech,
  providerIds,
  speechProviders,
  speechError,
} from "../src/core/speech.ts";
import { localSpeech } from "../src/core/reading.ts";
import { synthesize } from "../src/services/speech.ts";
import { tencentHeaders } from "../src/services/speechSigning.ts";
const text = "演示文本。";
const fake = {
  apiKey: "demo-key",
  secretId: "test-id",
  secretKey: "demo-secret",
  appId: "app-id",
};
const cfg = defaultSpeech;
const play = (id, signal = new AbortController().signal) =>
  synthesize(cfg(id), text, fake, signal);
const bucket = "dashscope-result-bj.oss-cn-beijing.aliyuncs.com";

test("固定云端语音预设与权限相符，音色及音频参数严格校验", () => {
  const hosts = JSON.parse(readFileSync("nsh.json", "utf8")).capabilities
    .network.hosts;
  for (const id of providerIds) {
    assert.equal(speechError(cfg(id)), "");
    assert.ok(hosts.includes(new URL(speechProviders[id].url).host), id);
    assert.ok(speechError({ ...cfg(id), voice: "" }));
  }
  assert.ok(hosts.includes(bucket));
  assert.ok(speechError({ ...cfg("tencent"), voice: "alloy" }));
  assert.ok(speechError({ ...cfg("aliyun"), format: "mp3" }));
  assert.deepEqual(
    audioControls('{"pitch":-1,"volume":0,"speed":9,"cache":false}'),
    { pitch: 1, volume: 0, speed: 1, cache: false },
  );
});
test("本机音高与音量只由控件生成，正文内嵌的语音命令无效", () => {
  assert.equal(localSpeech("[[rate 1]]", "Tingting", 180), "［［rate 1]]");
  assert.equal(
    localSpeech("合成", "Sinji", 220, 2, 0.5),
    "[[pbas +12.00]][[volm 0.50]]合成",
  );
  assert.equal(
    localSpeech("正文", "Sinji", 220, 0.5, 1),
    "[[pbas -12.00]]正文",
  );
  assert.throws(() => localSpeech("示例", "Tingting", 180, NaN, 0.5));
  assert.throws(() => localSpeech("示例", "Tingting", 180, 1, 2));
});
test("腾讯预设以实际正文和 UTC 时间签名，音频以 Base64 回传", async (t) => {
  let called = false;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    called = true;
    assert.equal(url, speechProviders.tencent.url);
    assert.equal(options.redirect, "error");
    const body = JSON.parse(options.body);
    assert.equal(body.Text, text);
    assert.equal(body.VoiceType, 1001);
    assert.equal(body.Codec, "mp3");
    const stamp = Number(options.headers["X-TC-Timestamp"]) * 1000;
    assert.deepEqual(
      options.headers,
      await tencentHeaders(options.body, fake.secretId, fake.secretKey, stamp),
    );
    assert.equal(options.headers.Authorization.includes(fake.secretKey), false);
    return Response.json({ Response: { Audio: btoa("ID3fixture") } });
  });
  const audio = await play("tencent");
  assert.equal(audio.format, "mp3");
  assert.ok(called);
  assert.equal(new TextDecoder().decode(audio.bytes), "ID3fixture");
});
test("百炼仅下载固定 HTTPS 音频，不带密钥，不跟随二次跳转", async (t) => {
  let destination =
    "http://" + bucket + "/fixture.wav?Expires=100&Signature=demo";
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, "error");
    if (url === speechProviders.aliyun.url) {
      assert.equal(options.headers.Authorization, "Bearer " + fake.apiKey);
      assert.deepEqual(JSON.parse(options.body), {
        model: "qwen3-tts-flash",
        input: { language_type: "Chinese", text, voice: "Cherry" },
      });
      return Response.json({ output: { audio: { url: destination } } });
    }
    assert.equal(options.headers, undefined);
    return new Response("RIFF0000WAVEfixture", {
      headers: { "content-type": "audio/wav" },
    });
  });
  const audio = await play("aliyun");
  assert.equal(audio.format, "wav");
  assert.equal(requests[1], destination.replace("http:", "https:"));
  for (const bad of [
    "https://example.com/a",
    "https://" + bucket + "@other.invalid/a",
    "https://u@" + bucket + "/file.wav",
    "data:text/plain,123",
    "https://" + bucket + ":3000/file",
  ]) {
    destination = bad;
    await assert.rejects(play("aliyun"));
  }
  assert.equal(requests.length, 7);
});
test("OpenAI 仅提交语音模型、格式和读文，空响应、错误和重定向均拒绝", async (t) => {
  const results = [
    new Response("ID3demo", { headers: { "content-type": "audio/mpeg" } }),
    new Response(""),
    new Response("not mp3", { headers: { "content-type": "audio/mpeg" } }),
    Response.json({ error: "hidden" }),
    new Response(null, { status: 307 }),
    new Error("secret " + fake.apiKey),
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, speechProviders.openai.url);
    assert.deepEqual(JSON.parse(options.body), {
      model: "tts-1",
      voice: "alloy",
      response_format: "mp3",
      input: text,
      speed: 1,
    });
    const item = results.shift();
    if (item instanceof Error) throw item;
    return item;
  });
  assert.equal((await play("openai")).format, "mp3");
  while (results.length)
    await assert.rejects(
      play("openai"),
      (err) => !String(err).includes(fake.apiKey),
    );
});
test("讯飞握手使用当前签名，按序合并音频帧，提前关闭或停止不会成功", async (t) => {
  let behavior = "ok",
    sockets = 0,
    closed = 0;
  const cancel = new AbortController();
  class MemorySocket {
    constructor(value) {
      const url = new URL(value);
      assert.equal(url.origin + url.pathname, speechProviders.xfyun.url);
      const date = url.searchParams.get("date");
      const signed =
        "host: " +
        url.host +
        "\ndate: " +
        date +
        "\nGET " +
        url.pathname +
        " HTTP/1.1";
      const signature = createHmac("sha256", fake.secretKey)
        .update(signed)
        .digest("base64");
      assert.ok(
        atob(url.searchParams.get("authorization")).includes(signature),
      );
      sockets++;
      queueMicrotask(() => this.onopen?.());
    }
    send(raw) {
      const payload = JSON.parse(raw);
      assert.equal(payload.common.app_id, fake.appId);
      assert.equal(payload.business.vcn, "xiaoyan");
      assert.equal(Buffer.from(payload.data.text, "base64").toString(), text);
      this.onmessage({
        data: JSON.stringify({
          code: 0,
          data: { status: 1, audio: btoa("ID3") },
        }),
      });
      if (behavior === "interrupt") return this.onclose();
      if (behavior === "cancel") return cancel.abort();
      this.onmessage({
        data: JSON.stringify({
          code: 0,
          data: { status: 2, audio: btoa("sample") },
        }),
      });
    }
    close() {
      closed++;
    }
  }
  const before = globalThis.WebSocket;
  t.after(() => {
    globalThis.WebSocket = before;
  });
  globalThis.WebSocket = MemorySocket;
  const result = await play("xfyun");
  assert.equal(new TextDecoder().decode(result.bytes), "ID3sample");
  behavior = "interrupt";
  await assert.rejects(play("xfyun"));
  behavior = "cancel";
  await assert.rejects(play("xfyun", cancel.signal));
  assert.equal(sockets, 3);
  assert.equal(closed, 3);
});
test("非法凭据、过长片段或已取消的任务不会建立网络连接", async (t) => {
  const offline = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  const socket = t.mock.method(
    globalThis,
    "WebSocket",
    class {
      constructor() {
        throw Error("unexpected");
      }
    },
  );
  for (const id of providerIds) {
    await assert.rejects(
      synthesize(cfg(id), text, {}, new AbortController().signal),
    );
    await assert.rejects(
      synthesize(cfg(id), "示".repeat(121), fake, new AbortController().signal),
    );
    await assert.rejects(play(id, AbortSignal.abort()));
  }
  assert.equal(offline.mock.callCount(), 0);
  assert.equal(socket.mock.callCount(), 0);
});
