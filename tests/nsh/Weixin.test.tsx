import { test, open, expect } from "nsh/test";
const options = { width: 1216, height: 780, platform: "macos" as const };
const root = "https://ilinkai.weixin.qq.com/ilink/bot/";
const start = "POST " + root + "get_bot_qrcode?bot_type=3";
const poll = "GET " + root + "get_qrcode_status?qrcode=demo";
const receive = "POST " + root + "getupdates";
const send = "POST " + root + "sendmessage";
const qr = {
  body: {
    qrcode: "demo",
    qrcode_img_content: "https://example.invalid/mock-binding",
  },
};
const bound = {
  body: {
    status: "confirmed",
    ilink_user_id: "user-test",
    bot_token: "mock-token",
  },
};
const row = {
  message_type: 1,
  message_id: "abc",
  from_user_id: "user-test",
  context_token: "mock-context",
  item_list: [{ type: 1, text_item: { text: "/状态" } }],
};
test("绑定后只收本人私聊，手动预览确认才发送，凭据只在本次运行使用", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    network: {
      [start]: qr,
      [poll]: bound,
      [receive]: {
        body: {
          msgs: [
            row,
            { ...row, group_id: "group", message_id: "2" },
            { ...row, from_user_id: "other", message_id: "3" },
          ],
          get_updates_buf: "cursor",
        },
      },
      [send]: { body: { ret: 0 } },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("微信助手");
  expect(a.requests().length).toBe(0);
  await a.press("扫码绑定");
  await a.waitFor("已绑定本次会话");
  expect(a.requests().length).toBe(2);
  await a.press("收取消息");
  await a.waitFor("收到 1 条消息");
  await a.press("/状态");
  expect(a.value("id:wechatReply")?.includes("作品 1")).toBe(true);
  await a.press("预览回复");
  await a.press("取消回复");
  expect(a.requests().length).toBe(3);
  await a.clear("id:wechatReply");
  await a.type("id:wechatReply", "合成回复");
  await a.press("预览回复");
  await a.press("确认发送回复");
  await a.waitFor("回复已发送");
  expect(a.requests().length).toBe(4);
  const msg = JSON.parse(a.requests()[3].body!).msg;
  expect(msg.to_user_id).toBe("user-test");
  expect(msg.context_token).toBe("mock-context");
  expect(msg.item_list[0].text_item.text).toBe("合成回复");
  await a.press("复制为文本");
  await a.waitUntil(() => a.shows("已请求复制") || a.shows("已复制记录摘要"));
  const summary = a.clipboard()!;
  expect(summary.includes("回复 · 手动回复 · 4 字")).toBe(true);
  expect(summary.includes("收到 · 命令 · 3 字")).toBe(true);
  expect(
    /mock-token|mock-context|合成回复|user-test|\/状态/.test(summary),
  ).toBe(false);
  await a.press("清空记录摘要");
  await a.press("取消清空摘要");
  expect(a.enabled("复制为文本")).toBe(true);
  await a.press("清空记录摘要");
  await a.press("确认清空摘要");
  await a.waitFor("摘要已清空，私聊消息仍可查看");
  expect(a.enabled("复制为文本")).toBe(false);
  expect(a.shows("已回复 · /状态")).toBe(true);
  expect(a.requests().length).toBe(4);
  await a.press("断开连接");
  await a.press("确认断开连接");
  await a.waitFor("未连接");
  expect(a.shows("已回复 · /状态")).toBe(false);
  expect(
    /mock-token|mock-context|合成回复/.test(JSON.stringify(a.storage())),
  ).toBe(false);
});

test("取消扫码不会再轮询，拒绝非预设服务地址", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    network: {
      [start]: qr,
      [poll]: { body: { ...bound.body, baseurl: "https://example.invalid" } },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("微信机器人");
  await a.press("扫码绑定");
  await a.waitFor("请用微信扫码并确认");
  await a.press("取消扫码");
  await a.wait(610);
  expect(a.requests().length).toBe(1);
  await a.press("扫码绑定");
  await a.waitFor("当前会话使用其他地区的服务地址，暂不支持");
  expect(a.requests().length).toBe(3);
  expect(a.shows("收取消息")).toBe(false);
});

test("微信设置中心的未连接卡片和原版边界一致，离线预演与修改模型不启动扫码", async () => {
  const a = await open("../../App.tsx", { ...options, width: 1512, height: 875 });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("id:settings-weixin");
  await a.waitFor("未配置，请先到「模型管理」添加文本模型");
  for (const [id, y] of [
    ["weixin-binding", 164],
    ["weixin-model", 279],
    ["weixin-help", 443],
  ] as const) {
    const frame = a.layout("id:" + id)!;
    expect(Math.abs(frame.y - y) <= 2).toBe(true);
    expect(Math.abs(frame.x - 337) <= 1).toBe(true);
    expect(Math.abs(frame.width - 1055) <= 1).toBe(true);
  }
  await a.type("id:botCommand", "/状态");
  await a.press("本地预演");
  await a.waitFor("对话 1 · /状态");
  expect(a.shows("id:weixin-conversation")).toBe(false);
  await a.setViewport(530, 645);
  await a.setColorScheme("dark");
  await a.press("修改默认模型");
  await a.waitFor("id:models-field-image_generation");
  expect(a.requests().length).toBe(0);
});

test("在设置中心刷新扫码后离开会停止旧轮询，离线预演和凭据不落盘", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    network: { [start]: qr, [poll]: bound },
  });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("id:settings-weixin");
  await a.press("id:weixin-start");
  await a.waitFor("请用微信扫码并确认");
  await a.press("刷新二维码");
  await a.waitFor("请用微信扫码并确认");
  await a.press("id:settings-record");
  await a.wait(620);
  expect(a.requests().length).toBe(2);
  await a.press("id:settings-weixin");
  await a.waitFor("未连接");
  expect(a.shows("id:loginCode")).toBe(false);
  expect(
    /mock-binding|mock-token|mock-context/.test(JSON.stringify(a.storage())),
  ).toBe(false);
});

test("微信设置中心需验证码时只在提交后继续轮询，跟随本机模型且不持久化任何凭据", async () => {
  const code = "mock123";
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "model.local.remembered": "local-test" },
    network: {
      [start]: qr,
      [poll]: { body: { status: "need_verifycode" } },
      [poll + "&verify_code=" + code]: bound,
    },
  });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("id:settings-weixin");
  await a.waitFor("跟随写作助手 · local-test");
  await a.press("扫码绑定");
  await a.waitFor("id:wxCode");
  expect(a.enabled("继续绑定")).toBe(false);
  await a.type("id:wxCode", code);
  expect(a.requests().length).toBe(2);
  await a.keyboard.press("enter");
  await a.waitFor("已绑定本次会话");
  expect(a.shows("id:wxCode")).toBe(false);
  expect(a.requests().length).toBe(3);
  await a.press("断开连接");
  await a.press("确认断开连接");
  expect(
    /mock-binding|mock-token|mock-context|mock123/.test(
      JSON.stringify(a.storage()),
    ),
  ).toBe(false);
});

const privateQuestion = "旧灯塔什么时候开放？";
const incoming = {
  body: {
    msgs: [
      {
        ...row,
        item_list: [{ type: 1, text_item: { text: privateQuestion } }],
      },
      {
        ...row,
        message_id: "def",
        item_list: [{ type: 1, text_item: { text: "另一条私聊不允许外发" } }],
      },
    ],
    get_updates_buf: "cursor",
  },
};
const localReply = "POST http://127.0.0.1:11434/api/generate";
const draftText = "请向灯塔管理员确认开放时间。";
async function inbox(code: string, delay = 0) {
  const a = await open("../../App.tsx", {
    ...options,
    storage: {
      "model.local.remembered": "base",
      "model.local.scene.weixin": code,
    },
    network: {
      [start]: qr,
      [poll]: bound,
      [receive]: incoming,
      [send]: { body: { ret: 0 } },
      ["POST https://api.deepseek.com/chat/completions"]: {
        body: {
          choices: [{ message: { content: draftText }, finish_reason: "stop" }],
        },
      },
      [localReply]: { delay, body: { done: true, response: draftText } },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("设置");
  await a.press("id:settings-weixin");
  await a.press("扫码绑定");
  await a.waitFor("已绑定本次会话");
  await a.press("收取消息");
  await a.waitFor("收到 2 条消息");
  await a.press(privateQuestion);
  await a.waitFor("AI 起草回复");
  expect(a.requests().length).toBe(3);
  return a;
}
test("微信助手明确起草才提交所选消息，模型使用独立默认，回复仍需编辑和确认", async () => {
  const a = await inbox("wechat-local");
  await a.press("AI 起草回复");
  await a.waitFor("已起草，核对后再发送");
  expect(a.value("id:wechatReply")).toBe(draftText);
  expect(a.requests().length).toBe(4);
  const request = a.requests()[3].body!;
  expect(JSON.parse(request).model).toBe("wechat-local");
  expect(request.includes(privateQuestion)).toBe(true);
  expect(/另一条私聊|mock-context|mock-token|user-test/.test(request)).toBe(
    false,
  );
  await a.type("id:wechatReply", "谢谢！");
  await a.press("预览回复");
  expect(a.requests().length).toBe(4);
  await a.press("确认发送回复");
  await a.waitFor("回复已发送");
  expect(
    JSON.parse(a.requests()[4].body!).msg.item_list[0].text_item.text,
  ).toBe(draftText + "谢谢！");
  const stored = JSON.stringify(a.storage());
  expect(/另一条私聊|mock-context|mock-token|user-test|灯塔/.test(stored)).toBe(
    false,
  );
  const record = JSON.parse(a.storage()["ai.invocations.v1"])[0];
  expect(record.task).toBe("微信助手");
  expect(record.bookId).toBe(0);
});
test("微信模型起草时作者修改不会被迟到的答复覆盖，取消云端授权不发送", async () => {
  const a = await inbox("wechat-local", 600);
  await a.press("AI 起草回复");
  await a.type("id:wechatReply", "我的手动回复");
  await a.waitFor("内容已变化，保留当前回复");
  expect(a.value("id:wechatReply")).toBe("我的手动回复");
  expect(a.requests().length).toBe(4);
  const b = await inbox("[远程:deepseek] draft");
  await b.press("AI 起草回复");
  await b.waitFor("取消请求");
  expect(b.requests().length).toBe(3);
  await b.press("取消请求");
  await b.waitFor("已取消起草");
  expect(b.value("id:wechatReply")).toBe("");
  expect(b.requests().length).toBe(3);
  await b.press("AI 起草回复");
  await b.waitFor("取消请求");
  await b.type("id:remoteKey", "mock-secret-weixin");
  await b.press("确认发送这一次");
  await b.waitFor("已起草，核对后再发送");
  expect(b.value("id:wechatReply")).toBe(draftText);
  expect(b.requests().length).toBe(4);
  expect(b.requests()[3].body!.includes(privateQuestion)).toBe(true);
  expect(
    /另一条私聊|mock-context|mock-token|user-test/.test(b.requests()[3].body!),
  ).toBe(false);
  expect(/mock-secret-weixin|灯塔/.test(JSON.stringify(b.storage()))).toBe(
    false,
  );
});
