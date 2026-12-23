import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
import { profileDefaults } from "../../src/core/bookProfile";

function setup() {
  const lib = initial();
  lib.books[0].name = "月光渡";
  lib.books[0].profile = {
    ...profileDefaults(),
    category: "科幻未来",
    intro: "许多星星",
    tags: ["星际"],
  };
  lib.books[0].chapters[0].body = "私密正文";
  lib.books.push({ ...book(2), localBookId: 2, name: "青山" });
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
test("封面工坊 · 仅明确提交的描述、风格、色调和尺寸发到本机", async () => {
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1216,
    height: 890,
    storage: setup(),
    network: {
      "POST http://127.0.0.1:7860/sdapi/v1/txt2img": () => ({
        body: { images: ["bad"] },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("封面制作");
  await a.waitFor("AI 生图配置");
  await a.press("带入资料");
  expect(a.value("id:coverPrompt")).toBe("科幻未来，星际，许多星星");
  await a.press("撤销修改");
  await a.type("id:coverPrompt", "海上孤帆");
  await a.press("水墨玄幻");
  await a.press("冷色");
  await a.press("576 × 1024");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机生成封面");
  await a.waitFor("生成失败，请检查本机接口或图片格式和大小");
  const request = JSON.parse(a.requests()[0].body!);
  expect(request.prompt).toBe("海上孤帆，水墨玄幻风格，冷色色调");
  expect(request.width).toBe(576);
  expect(request.height).toBe(1024);
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].coverOverride).toBe(
    null,
  );
  await a.press("历史");
  await a.waitFor("暂无封面记录");
});
test("封面工坊 · 绑定与标题排版不切走当前作品，拖动、缩放、恢复原图", async () => {
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1190,
    height: 900,
    storage: setup(),
  });
  await a.waitFor("已保存");
  await a.press("封面制作");
  await a.press("文字排版与应用");
  await a.press("id:coverBoundBook");
  await a.press("青山");
  await a.press("叠加封面标题");
  expect(a.value("id:coverTitle")).toBe("青山");
  await a.press("叠加作者名");
  await a.type("id:coverAuthor", "听风");
  await a.press("横向排版");
  await a.press("楷体");
  await a.press("青蓝");
  await a.press("描边");
  const start = a.layout("id:coverTitleLayer")!;
  await a.drag("id:coverTitleLayer", { y: 54 });
  expect(a.layout("id:coverTitleLayer")!.y > start.y + 30).toBe(true);
  await a.drag("id:coverResize", { x: -56, y: -32 });
  expect(a.layout("id:coverTitleLayer")!.width < start.width - 20).toBe(true);
  await a.press("恢复为纯画面");
  expect(a.shows("id:coverTitleLayer")).toBe(false);
  await a.press("书架");
  await a.press("继续写作");
  expect(a.value("id:draft")).toBe("私密正文");
  expect(a.requests().length).toBe(0);
});
test("封面工坊 · 窄窗验证输入、润色入口、本地素材无请求", async () => {
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 500,
    height: 490,
    storage: setup(),
  });
  await a.waitFor("已保存");
  await a.press("封面制作");
  await a.press("确认本机生成封面");
  await a.waitFor("请填写画面描述");
  await a.type("id:coverPrompt", "雨夜");
  await a.press("AI 润色");
  await a.waitFor("请先在模型管理选择本机文本模型");
  await a.press("文字排版与应用");
  await a.press("id:coverBoundBook");
  await a.press("不绑定书籍");
  await a.waitFor("未绑定时可下载图片。绑定作品后可将封面应用到书架。");
  await a.press("AI 生图配置");
  expect(a.value("id:coverPrompt")).toBe("雨夜");
  expect(a.requests().length).toBe(0);
});
test("封面工坊 · 润色前确认所选本机模型和描述，撤销不改稿件", async () => {
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1180,
    height: 840,
    storage: { ...setup(), "model.local.remembered": "fixture" },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "水光与天色相接" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("封面制作");
  await a.type("id:coverPrompt", "海景");
  await a.press("清新");
  await a.press("AI 润色");
  await a.waitFor("本机文本模型 · fixture");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机润色");
  await a.waitFor("已完成润色");
  const body = JSON.parse(a.requests()[0].body!);
  expect(body.prompt.includes("海景，清新色调")).toBe(true);
  expect(/私密正文|许多星星|月光渡/.test(body.prompt)).toBe(false);
  expect(a.value("id:coverPrompt")).toBe("水光与天色相接");
  await a.press("撤销修改");
  expect(a.value("id:coverPrompt")).toBe("海景");
  expect(a.requests().length).toBe(1);
});
const imageProfileKey = "model.image.profiles.v1";
const imageCode = "[远程:openai] test-cover";
const coverEndpoint = "https://api.openai.com/v1/images/generations";
const coverFixture =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
async function artStudio() {
  const settings = JSON.stringify({
    selected: imageCode,
    profiles: [
      { code: "sd-webui", name: "SD", enabled: true },
      { code: imageCode, name: "云端封面", enabled: true },
    ],
  });
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1260,
    height: 940,
    storage: { ...setup(), [imageProfileKey]: settings },
    network: {
      ["POST " + coverEndpoint]: {
        body: { data: [{ b64_json: coverFixture }] },
      },
      "POST http://127.0.0.1:7860/sdapi/v1/txt2img": {
        body: { images: [coverFixture] },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("封面制作");
  await a.waitFor("核对云端封面请求");
  return a;
}
test("封面工坊 · 云端核对、撤回及跨书图库归属，生成不会直接应用封面", async () => {
  const a = await artStudio();
  await a.press("id:coverBoundBook");
  await a.press("青山");
  await a.type("id:coverPrompt", "江畔小舟");
  await a.press("核对云端封面请求");
  await a.waitFor("text:" + coverEndpoint);
  expect(a.requests().length).toBe(0);
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  expect(a.requests().length).toBe(0);
  await a.press("核对云端封面请求");
  await a.waitFor("id:remoteKey");
  await a.type("id:remoteKey", "simulated-artist-key");
  await a.press("确认发送这一次");
  await a.waitUntil(
    () => !!JSON.parse(a.storage()["library.v1"]).books[1].artist?.length,
  );
  const { books, index } = JSON.parse(a.storage()["library.v1"]);
  expect(a.requests().length).toBe(1);
  const request = JSON.parse(a.requests()[0].body!);
  expect(request.prompt.startsWith("江畔小舟\n画面中不要出现：水印")).toBe(
    true,
  );
  expect(request.size).toBe("768x1152");
  expect(/青山|私密正文|月光渡/.test(a.requests()[0].body!)).toBe(false);
  expect(JSON.stringify(a.storage()).includes("simulated-artist-key")).toBe(
    false,
  );
  expect(index).toBe(0);
  expect(books[0].artist ?? []).toEqual([]);
  expect(books[0].chapters[0].body).toBe("私密正文");
  expect(books[1].artist[0].scene).toBe("cover");
  expect(books[1].artist[0].modelCode).toBe(imageCode);
  expect(books[1].artist[0].prompt).toBe("江畔小舟");
  expect(books[1].coverOverride).toBe(null);
  expect(JSON.parse(a.storage()["ai.invocations.v1"])[0].bookId).toBe(2);
});
test("临时切换本机封面模型且解除绑定，仅保留工坊记录，不向任意作品加图", async () => {
  const a = await artStudio();
  await a.press("id:coverBoundBook");
  await a.press("不绑定书籍");
  await a.press("id:cover-image-model");
  await a.press("id:cover-model-sd-webui");
  await a.type("id:coverPrompt", "江畔小舟");
  await a.press("确认本机生成封面");
  await a.waitUntil(() => !!a.storage()["ai.invocations.v1"]);
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].url).toBe("http://127.0.0.1:7860/sdapi/v1/txt2img");
  const request = JSON.parse(a.requests()[0].body!);
  expect(request.negative_prompt.includes("watermark")).toBe(true);
  expect(JSON.parse(a.storage()[imageProfileKey]).selected).toBe(imageCode);
  const { books } = JSON.parse(a.storage()["library.v1"]);
  expect(books[0].artist ?? []).toEqual([]);
  expect(books[1].artist ?? []).toEqual([]);
  expect(JSON.parse(a.storage()["ai.invocations.v1"])[0].bookId).toBe(0);
});
