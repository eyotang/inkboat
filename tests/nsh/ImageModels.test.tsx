import { expect, open, test } from "nsh/test";
import { decode, initial } from "../../src/core/library";
import { readImageSettings } from "../../src/core/imageModels";
import { readInvocations } from "../../src/core/records";

const imageProfiles = "model.image.profiles.v1",
  invocations = "ai.invocations.v1";
const modelsURL = "https://api.openai.com/v1/models",
  localURL = "http://127.0.0.1:11434/v1/models";
const generateURL = "https://api.openai.com/v1/images/generations";
const image =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const localModel = "sim-draw-local",
  localCode = "[v1] " + localModel;
const model = "sim-draw-remote",
  code = "[远程:openai] " + model;
const listKey = "local-fixture-model-list-only",
  key = "local-fixture-image-only";
const privateBook = "浮舟渡记",
  privateDraft = "这段正文只留在本书",
  privateName = "私藏角色甲",
  privateWorld = "未选择的世界地图描述";
const prompt = "雨巷白衣，一柄青伞",
  negative = "霓虹水印";
const network = {
  ["GET " + localURL]: {
    body: {
      data: [
        { id: localModel },
        { id: localModel },
        { id: "invalid/code?foo" },
      ],
    },
  },
  ["GET " + modelsURL]: {
    body: { data: [{ id: model }, { id: "https://invalid.example" }] },
  },
  ["POST " + generateURL]: { body: { data: [{ b64_json: image }] } },
};
const options = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  network,
};
function fixture(): Record<string, string> {
  const l = initial(),
    b = l.books[0];
  b.name = privateBook;
  b.chapters[0].body = privateDraft;
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function home(storage = fixture()) {
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  return a;
}
type Desk = Awaited<ReturnType<typeof home>>;
async function manage(a: Desk) {
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.waitFor("id:slot-图像生成");
  await a.press("id:slot-图像生成");
  await a.waitFor("id:image-models");
}
async function artist(a: Desk) {
  await a.press("继续写作");
  await a.press("画师");
  await a.waitFor("id:artist-dialog");
}
const settings = (a: Desk) => readImageSettings(a.storage()[imageProfiles]);
const book = (a: Desk) => decode(a.storage()["library.v1"]).books[0];
const records = (a: Desk) => readInvocations(a.storage()[invocations] ?? null);
function preview(a: Desk, field: string) {
  const raw = a.texts().find((t) => t.includes('"' + field + '":'));
  expect(!!raw).toBe(true);
  return JSON.stringify(JSON.parse(raw!));
}
function noStoredKeys(a: Desk) {
  const raw = JSON.stringify(a.storage());
  for (const marker of [listKey, key]) expect(raw.includes(marker)).toBe(false);
}
function notShared(raw: string) {
  for (const marker of [
    privateBook,
    privateDraft,
    privateName,
    privateWorld,
    listKey,
    key,
  ])
    expect(raw.includes(marker)).toBe(false);
}

test("首页图像生成槽位只查询本机列表，新增、停用、重开与移除保留其他项", async () => {
  const a = await home();
  await manage(a);
  expect(a.requests().length).toBe(0);
  await a.press("id:image-add");
  expect(a.enabled("id:image-save")).toBe(false);
  await a.press("id:image-list");
  await a.waitFor(localModel);
  expect(a.requests().length).toBe(1);
  const req = a.requests()[0];
  expect(req.url).toBe(localURL);
  expect(req.method).toBe("GET");
  expect(!req.body).toBe(true);
  expect(
    JSON.stringify(req.headers).toLowerCase().includes("authorization"),
  ).toBe(false);
  expect(a.shows("invalid/code?foo")).toBe(false);
  await a.press(localModel);
  await a.type("id:image-name", "本机图样");
  await a.press("id:image-save");
  await a.waitFor("本机图样");
  expect(settings(a).selected).toBe(localCode);
  expect(settings(a).profiles.length).toBe(2);
  await a.press("id:image-toggle-" + localCode);
  await a.waitFor("图片模型已保存");
  expect(settings(a).selected).toBe("");
  expect(settings(a).profiles[1].enabled).toBe(false);
  expect(records(a).length).toBe(0);
  const cold = await home(a.storage());
  await manage(cold);
  await cold.setViewport(530, 510);
  expect(cold.enabled("id:image-default-" + localCode)).toBe(false);
  await cold.press("id:image-toggle-" + localCode);
  await cold.waitFor("图片模型已保存");
  await cold.press("id:image-default-" + localCode);
  await cold.waitFor("已设为默认");
  expect(settings(cold).selected).toBe(localCode);
  await cold.press("id:image-edit-" + localCode);
  expect(cold.value("id:image-code")).toBe(localModel);
  await cold.type("id:image-name", "改名");
  await cold.press("id:image-save");
  await cold.waitFor("本机图样改名");
  await cold.press("id:image-delete-" + localCode);
  await cold.waitFor("仅删除配置，保留图库");
  expect(settings(cold).profiles.length).toBe(2);
  await cold.press("确认删除");
  expect(settings(cold).selected).toBe("");
  expect(settings(cold).profiles[0].code).toBe("sd-webui");
  expect(settings(cold).profiles.length).toBe(1);
  expect(cold.requests().length).toBe(0);
});

test("预设 OpenAI 列表在核对前零请求，取消保持表单，单次授权仅发 GET", async () => {
  const a = await home();
  await manage(a);
  await a.press("id:image-add");
  await a.press("id:image-provider-openai");
  await a.type("id:image-name", "远端图样");
  await a.press("id:image-list");
  await a.waitFor("核对云端请求 · OpenAI");
  await a.waitFor("text:" + modelsURL);
  expect(preview(a, "method")).toBe('{"method":"GET"}');
  expect(a.requests().length).toBe(0);
  await a.type("id:remoteKey", listKey);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  expect(a.value("id:image-name")).toBe("远端图样");
  await a.press("id:image-list");
  await a.waitFor("核对云端请求 · OpenAI");
  expect(a.value("id:remoteKey")).toBe("");
  expect(a.enabled("确认发送这一次")).toBe(false);
  await a.type("id:remoteKey", listKey);
  await a.press("本次运行记住密钥 · 关");
  await a.press("确认发送这一次");
  await a.waitFor(model);
  expect(a.shows("text:https://invalid.example")).toBe(false);
  expect(a.requests().length).toBe(1);
  const req = a.requests()[0];
  expect(req.url).toBe(modelsURL);
  expect(req.method).toBe("GET");
  expect(!req.body).toBe(true);
  expect(req.headers["authorization"]).toBe("Bearer " + listKey);
  await a.press(model);
  await a.press("id:image-save");
  await a.waitFor("远端图样");
  expect(settings(a).selected).toBe(code);
  expect(records(a).length).toBe(0);
  await a.press("id:image-close");
  await a.press(a.shows("返回首页") ? "返回首页" : "书架");
  await artist(a);
  await a.type("id:artist-prompt", prompt);
  await a.press("id:artist-generate");
  await a.waitFor("核对云端请求 · OpenAI");
  expect(a.enabled("确认发送这一次")).toBe(false);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(1);
  noStoredKeys(a);
});

test("画师每次核对 OpenAI 生成请求，取消零发送，批准只发预览字段，日志与冷启无密钥", async () => {
  const a = await home();
  await manage(a);
  await a.press("id:image-add");
  await a.press("id:image-provider-openai");
  await a.type("id:image-code", model);
  await a.press("id:image-save");
  await a.waitFor("图片模型已保存");
  await a.press("id:image-close");
  await a.press(a.shows("返回首页") ? "返回首页" : "书架");
  await artist(a);
  await a.waitFor("跟随默认 · " + model);
  await a.press("id:artist-world");
  await a.type("id:artist-prompt", privateWorld);
  await a.press("id:artist-character");
  await a.type("id:artist-name", privateName);
  await a.type("id:artist-prompt", prompt);
  await a.type("id:artist-negative", negative);
  await a.press("id:artist-generate");
  await a.waitFor("核对云端请求 · OpenAI");
  await a.waitFor("text:" + generateURL);
  const approved = preview(a, "prompt");
  notShared(approved);
  expect(approved).toBe(
    JSON.stringify({
      model,
      prompt: prompt + "\n画面中不要出现：" + negative,
      n: 1,
      response_format: "b64_json",
    }),
  );
  expect(a.requests().length).toBe(0);
  await a.keyboard.press("escape");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  expect(book(a).artist?.length ?? 0).toBe(0);
  expect(a.value("id:artist-prompt")).toBe(prompt);
  await a.press("id:artist-generate");
  await a.waitFor("核对云端请求 · OpenAI");
  expect(preview(a, "prompt")).toBe(approved);
  await a.type("id:remoteKey", key);
  await a.press("本次运行记住密钥 · 关");
  await a.press("确认发送这一次");
  await a.waitFor("已生成");
  expect(a.requests().length).toBe(1);
  const req = a.requests()[0];
  expect(req.method).toBe("POST");
  expect(req.url).toBe(generateURL);
  expect(req.body).toBe(approved);
  expect(req.headers["authorization"]).toBe("Bearer " + key);
  const b = book(a);
  expect(b.chapters[0].body).toBe(privateDraft);
  expect(b.artist?.length).toBe(1);
  const row = b.artist![0];
  expect(row.modelCode).toBe(code);
  expect(row.prompt).toBe(prompt);
  expect(row.negativePrompt).toBe(negative);
  expect(row.title).toBe("角色立绘：" + privateName);
  expect(row.imageUrl).toBe("data:image/png;base64," + image);
  const history = records(a);
  expect(history.length).toBe(2);
  expect(history[1].status).toBe("已取消");
  expect(history[0].status).toBe("成功");
  expect(history[0].task).toBe("角色立绘");
  expect(history[0].image).toBe(true);
  expect(history[0].bookId).toBe(b.localBookId);
  expect(history[0].model).toBe(code);
  for (const marker of [
    privateDraft,
    privateName,
    prompt,
    negative,
    image,
    generateURL,
  ])
    expect(a.storage()[invocations].includes(marker)).toBe(false);
  await a.press("id:artist-generate");
  await a.waitFor("核对云端请求 · OpenAI");
  expect(a.enabled("确认发送这一次")).toBe(true);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(1);
  noStoredKeys(a);
  const cold = await home(a.storage());
  await artist(cold);
  await cold.waitFor("跟随默认 · " + model);
  await cold.type("id:artist-prompt", prompt);
  await cold.press("id:artist-generate");
  await cold.waitFor("核对云端请求 · OpenAI");
  expect(cold.value("id:remoteKey")).toBe("");
  expect(cold.enabled("确认发送这一次")).toBe(false);
  await cold.press("取消请求");
  await cold.waitFor("已取消云端请求");
  expect(cold.requests().length).toBe(0);
  noStoredKeys(cold);
});

test("图片模型配置异常时保留原文，禁止回写和未核准的外部地址", async () => {
  const raw = JSON.stringify({
    profiles: [
      { name: "异常预设", code: "https://invalid.example", enabled: true },
    ],
    selected: "https://invalid.example",
  });
  const a = await home({ ...fixture(), [imageProfiles]: raw });
  await manage(a);
  await a.waitFor("图片模型配置读取失败，已保留原记录。请重新打开核对。");
  expect(a.enabled("id:image-add")).toBe(false);
  expect(a.enabled("id:image-default-sd-webui")).toBe(false);
  expect(a.shows("异常预设")).toBe(false);
  await a.press("id:image-close");
  expect(a.storage()[imageProfiles]).toBe(raw);
  expect(a.requests().length).toBe(0);
});
