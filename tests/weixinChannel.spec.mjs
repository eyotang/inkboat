import test from "node:test";
import assert from "node:assert/strict";
import { createWeixinClient } from "../src/services/weixin.ts";
import { directMessages, ExpiredLogin } from "../src/core/weixinChannel.ts";

test("消息按绑定人、方向、私聊、可回复上下文过滤，支持语音文字", () => {
  const row = {
    message_id: 14,
    message_type: 1,
    from_user_id: "test",
    context_token: "abc",
    item_list: [{ type: 3, voice_item: { text: "声" } }],
  };
  const bad = [
    { message_type: 2 },
    { from_user_id: "other" },
    { group_id: "other" },
    { context_token: "" },
    { item_list: [] },
    { message_id: "" },
  ];
  assert.deepEqual(
    directMessages(
      [row, ...bad.map((v, i) => ({ ...row, message_id: i, ...v })), row],
      "test",
    ),
    [{ id: "14", text: "声", context: "abc" }],
  );
});

test("微信模拟绑定、扫码验证、会话过期及接口错误不暴露凭据", async () => {
  const signal = new AbortController().signal;
  const responses = [
    { qrcode: "abc", qrcode_img_content: "mock" },
    { status: "need_verifycode" },
    { status: "confirmed", bot_token: "mock", ilink_user_id: "me" },
    { ret: -14 },
    { ret: 7 },
  ];
  const requests = [];
  const api = createWeixinClient(async (url, init) => {
    requests.push({ url, init });
    return Response.json(responses.shift());
  });
  const { ticket } = await api.start(signal);
  assert.equal((await api.poll(ticket, "", signal)).status, "need_verifycode");
  const { binding } = await api.poll(ticket, "123456", signal);
  assert(requests[2].url.endsWith("qrcode=abc&verify_code=123456"));
  assert(requests.slice(0, 3).every(({ init }) => !init.headers.Authorization));
  await assert.rejects(api.receive(binding, "", signal), ExpiredLogin);
  await assert.rejects(api.reply(binding, "ctx", "draft", signal));
  assert.equal(requests[3].init.headers.Authorization, "Bearer mock");
  assert(
    requests.every(
      ({ url, init }) => init.redirect === "error" && !url.includes("mock"),
    ),
  );
});

test("19 位相邻消息编号无损区分，文本中的 JSON 和空回复响应不受影响", async () => {
  const signal = new AbortController().signal;
  const binding = { user: "me", token: "mock" };
  const text = '{"message_id":7516059584577459123}';
  const item = {
    message_type: 1,
    from_user_id: "me",
    context_token: "ctx",
    item_list: [{ type: 1, text_item: { text } }],
  };
  const ids = ["7516059584577459123", "7516059584577459124"];
  const source = JSON.stringify({
    msgs: ids.map((id) => ({ ...item, message_id: "num" + id })),
  }).replace(/"num(\d+)"/g, "$1");
  const api = createWeixinClient(async (url) =>
    url.endsWith("sendmessage")
      ? new Response(null, { status: 204 })
      : new Response(source),
  );
  const batch = await api.receive(binding, "", signal);
  assert.deepEqual(
    batch.items.map((x) => x.id),
    ids,
  );
  assert.equal(batch.items[0].text, text);
  await api.reply(binding, "ctx", "ok", signal);
});

test("过长或不可表示的二维码不会进入轮询", async () => {
  for (const content of ["x".repeat(513), "x\ny", "不支持"]) {
    const api = createWeixinClient(async () =>
      Response.json({ qrcode: "ticket", qrcode_img_content: content }),
    );
    await assert.rejects(api.start(new AbortController().signal));
  }
});
