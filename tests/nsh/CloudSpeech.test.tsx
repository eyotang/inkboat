import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { sampleLine, speechProviders } from "../../src/core/speech";
const route = "POST " + speechProviders.openai.url;
const tencent = "POST " + speechProviders.tencent.url;
const aliyun = "POST " + speechProviders.aliyun.url;
const fake = "offline-test-fixture";
const clip = { headers: { "content-type": "audio/mpeg" }, body: "ID3fixture" };
function storage() {
  const l = initial(),
    book = l.books[0];
  book.chapters[0].body = "灯光。潮声。";
  book.chapters.push({ ...chapter(2), title: "归航", body: "下一章。" });
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}
const opts = {
  platform: "macos" as const,
  width: 1070,
  height: 780,
  clock: {},
  storage: storage(),
};
async function setup() {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    network: { [route]: clip },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("OpenAI 兼容服务");
  return a;
}
test("云端试听需确认，播放固定样句，重启保留云端选择和音色，仍需重新提供密钥", async () => {
  const a = await setup();
  await a.press("nova");
  await a.press("保存配置");
  await a.press("连接测试与试听");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.waitFor(sampleLine);
  expect(a.requests().length).toBe(0);
  await a.press("取消发送");
  await a.waitFor("已取消云端朗读");
  expect(a.requests().length).toBe(0);
  await a.press("连接测试与试听");
  await a.type("id:speech-apiKey", fake);
  await a.press("本次运行记住语音密钥 · 关");
  await a.press("确认发送本次朗读");
  await a.waitFor("模拟 · 1 / 停止 · 0 / 云端/1.00/1.00 mp3");
  await a.wait(600);
  await a.waitFor("连接成功，试听完成");
  const req = a.requests()[0];
  expect(req.body!.includes("灯光")).toBe(false);
  expect(JSON.parse(req.body!).input).toBe(sampleLine);
  expect(JSON.parse(req.body!).voice).toBe("nova");
  expect(JSON.stringify(a.storage()).includes(fake)).toBe(false);
  const cold = await open("./ListenProbe.tsx", {
    ...opts,
    storage: a.storage(),
    network: { [route]: clip },
  });
  await cold.waitFor("已保存");
  await cold.press("听书");
  await cold.press("朗读设置");
  expect(cold.accessibility("id:readerCloud")?.selected).toBe(true);
  expect(cold.requests().length).toBe(0);
  expect(cold.value("id:speechVoice")).toBe("nova");
  await cold.press("连接测试与试听");
  expect(cold.value("id:speech-apiKey")).toBe("");
  await cold.press("取消发送");
  expect(cold.requests().length).toBe(0);
  await cold.press("系统朗读");
  expect(cold.accessibility("id:readerSystem")?.selected).toBe(true);
  expect(cold.accessibility("id:readerVoice-Tingting")?.selected).toBe(true);
});
test("云端按段合成，中断后缓存重播，下一章另行确认", async () => {
  const a = await setup();
  await a.press("id:readerGap");
  await a.press("立即");
  await a.press("朗读章节标题");
  await a.press("关闭");
  await a.press("id:playListen");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.waitFor("灯光。\n潮声。");
  await a.type("id:speech-apiKey", fake);
  await a.press("本次运行记住语音密钥 · 关");
  await a.press("确认发送本次朗读");
  await a.waitFor("模拟 · 1 / 停止 · 0 / 云端/1.00/1.00 mp3");
  await a.press("id:playListen");
  await a.wait(900);
  expect(a.requests().length).toBe(1);
  await a.press("id:playListen");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.waitFor("1 段 · 3 字符");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送本次朗读");
  await a.wait(1100);
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.waitFor("下一章。");
  expect(a.requests().length).toBe(2);
  expect(JSON.parse(a.requests()[1].body!).input).toBe("潮声。");
  await a.press("取消发送");
  await a.wait(850);
  expect(a.requests().length).toBe(2);
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].listen,
  ).toBe(6);
  expect(JSON.stringify(a.storage()).includes(fake)).toBe(false);
  await a.press("朗读设置");
  await a.press("忘记语音密钥");
  await a.press("关闭");
  await a.press("id:playListen");
  await a.waitFor("密钥仅在本次运行使用，不写入书库和偏好设置");
  await a.press("取消发送");
});
test("腾讯签名和百炼音频均走离线语音模拟，未发送正文", async () => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    width: 530,
    height: 510,
    network: {
      [tencent]: { body: { Response: { Audio: "SUQzZmFrZQ==" } } },
      [aliyun]: {
        body: { output: { audio: { data: "UklGRgAAAABXQVZFZGF0YQ==" } } },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("连接测试与试听");
  await a.waitFor("核对云端朗读 · 腾讯云");
  await a.type("id:speech-secretId", "demo-id");
  await a.type("id:speech-secretKey", fake);
  await a.press("确认发送本次朗读");
  await a.wait(610);
  await a.waitFor("连接成功，试听完成");
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.requests()[0].body!).Text).toBe(sampleLine);
  await a.press("id:readerService");
  await a.press("阿里云百炼");
  await a.press("连接测试与试听");
  await a.type("id:speech-apiKey", fake);
  await a.press("确认发送本次朗读");
  await a.wait(620);
  await a.waitFor("模拟 · 2 / 停止 · 0 / 云端/1.00/1.00 wav");
  expect(a.requests().length).toBe(2);
  expect(JSON.stringify(a.storage()).includes(fake)).toBe(false);
});
test("设置中心、工具页及写作台朗读共用同一层确认，拒绝后无请求", async () => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    width: 1216,
    network: { [route]: clip },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("听书与朗读");
  await a.press("云端朗读");
  await a.press("OpenAI 兼容服务");
  await a.press("连接测试与试听");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.press("取消发送");
  await a.press("id:settings-close");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("从头朗读本章");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.waitFor("灯光。\n潮声。");
  await a.press("取消发送");
  await a.press("工具");
  await a.press("朗读这一章");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  expect(a.requests().length).toBe(0);
  await a.press("取消发送");
  await a.press("朗读设置");
  await a.press("切换本机朗读");
  await a.press("完成");
  await a.press("朗读这一章");
  await a.waitFor("模拟 · 1 / 停止 · 0 / Tingting/180 灯光。");
  expect(a.requests().length).toBe(0);
});
test("本机试听采用音高音量，云端播放使用调节后的语速音量", async () => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    network: { [route]: clip },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  const pitch = a.layout("id:speechPitch")!;
  await a.drag("label:音高", { x: pitch.width });
  const volume = a.layout("id:speechVolume")!;
  await a.drag("label:音量", { x: -volume.width / 2 });
  await a.press("试听");
  await a.waitFor(
    "模拟 · 1 / 停止 · 0 / Tingting/180 " + sampleLine + " 2/0.5",
  );
  await a.wait(550);
  expect(a.requests().length).toBe(0);
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("OpenAI 兼容服务");
  const rate = a.layout("id:speechRate")!;
  await a.drag("id:listenVoiceBody >> label:语速", { x: rate.width });
  await a.press("连接测试与试听");
  await a.type("id:speech-apiKey", fake);
  await a.press("确认发送本次朗读");
  await a.waitFor("模拟 · 2 / 停止 · 0 / 云端/2.00/0.50 mp3");
  await a.wait(600);
  const settings = JSON.parse(a.storage()["listening.voices.v1"]);
  expect(settings.speed).toBe(2);
  expect(settings.volume).toBe(0.5);
  expect(settings.pitch).toBe(2);
});
test("云端语音请求失败保存断点，重试仍需核对且取消不改变原稿", async () => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    network: { [route]: { status: 403, body: { message: fake } } },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("OpenAI 兼容服务");
  await a.press("关闭");
  await a.press("潮声。");
  await a.type("id:speech-apiKey", fake);
  await a.press("确认发送本次朗读");
  await a.waitFor("播放出错");
  await a.wait(700);
  await a.press("重试");
  await a.waitFor("核对云端朗读 · OpenAI 兼容服务");
  await a.press("取消发送");
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.requests()[0].body!).input).toBe("潮声。");
  expect(JSON.stringify(a.storage()).includes(fake)).toBe(false);
  const ch = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(ch.listen).toBe(3);
  expect(ch.body).toBe("灯光。潮声。");
});
test("中止合成不播迟到的片段，不发送下一句", async () => {
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    network: { [route]: { ...clip, delay: 1200 } },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("OpenAI 兼容服务");
  await a.press("关闭");
  await a.press("灯光。");
  await a.type("id:speech-apiKey", fake);
  await a.press("确认发送本次朗读");
  await a.waitFor("语音合成中");
  await a.press("id:playListen");
  await a.wait(1800);
  expect(a.requests().length).toBe(1);
  expect(a.texts().some((s) => s.startsWith("模拟 · 0 / 停止 · 0"))).toBe(true);
  await a.press("id:playListen");
  await a.waitFor("灯光。\n潮声。");
  expect(a.shows("第1章\n灯光。\n潮声。")).toBe(false);
  await a.press("取消发送");
  expect(a.requests().length).toBe(1);
});

test("切换百炼地域清除旧密钥，核对地址后才发送，重开保留已保存地域", async () => {
  const url =
    "https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
  const a = await open("./ListenProbe.tsx", {
    ...opts,
    network: {
      ["POST " + url]: {
        body: { output: { audio: { data: "UklGRgAAAABXQVZFZGF0YQ==" } } },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("听书");
  await a.press("朗读设置");
  await a.press("云端朗读");
  await a.press("id:readerService");
  await a.press("阿里云百炼");
  await a.type("id:reader-apiKey", fake);
  await a.press("id:readerRegion");
  await a.press("新加坡");
  expect(a.value("id:reader-apiKey")).toBe("");
  await a.press("保存配置");
  await a.waitFor("当前使用：阿里云百炼");
  await a.press("Serena");
  await a.waitFor("当前使用：阿里云百炼 · 有未保存的修改");
  await a.press("连接测试与试听");
  await a.waitFor("text:" + url);
  expect(a.requests().length).toBe(0);
  expect(a.value("id:speech-apiKey")).toBe("");
  await a.type("id:speech-apiKey", "singapore-fixture");
  await a.press("确认发送本次朗读");
  await a.wait(650);
  await a.waitFor("连接成功，试听完成");
  expect(a.requests().length).toBe(1);
  const cold = await open("./ListenProbe.tsx", {
    ...opts,
    storage: a.storage(),
    network: {},
  });
  await cold.waitFor("已保存");
  await cold.press("听书");
  await cold.press("朗读设置");
  await cold.waitFor("新加坡");
  expect(cold.value("id:speechVoice")).toBe("Cherry");
  expect(cold.requests().length).toBe(0);
});
