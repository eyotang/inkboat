import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPrompt,
  sizes,
  hex,
  titleGrid,
  layoutDefaults,
  moveLayer,
  readHistory,
} from "../src/core/cover.ts";
import { generateCover } from "../src/services/cover.ts";

test("封面 · 风格去重，手动换行不拆代理对，拖动与缩放限制在画板内", () => {
  assert.equal(buildPrompt(" ", "二次元", "暖色"), "");
  assert.equal(
    buildPrompt("二次元海湾", "二次元", "暖色"),
    "二次元海湾，暖色色调",
  );
  assert.equal(buildPrompt("海湾", "自动匹配", "自动匹配"), "海湾");
  assert.equal(hex("f90"), "#ff9900");
  assert.equal(hex("not-a-hex"), "#ffffff");
  assert.deepEqual(titleGrid("天🌙海\n峰", true, 3, 2), [
    ["天", "🌙"],
    ["海"],
    ["峰"],
  ]);
  const l = layoutDefaults("海湾");
  const translated = moveLayer(l, "title", -2, 8);
  assert.equal(translated.titleX, l.boxWidth / 2);
  assert.equal(translated.titleY, 1 - l.boxHeight / 2);
  const max = moveLayer(l, "resize", 2, 2);
  assert.deepEqual(max, {
    boxWidth: 1,
    boxHeight: 1,
    titleX: 0.5,
    titleY: 0.5,
  });
});
test("封面 · 只接受预置尺寸和本机图像，屏蔽网络历史图片", async () => {
  let calls = 0;
  const request = async (url, init) => {
    calls++;
    assert.equal(url, "http://127.0.0.1:7860/sdapi/v1/txt2img");
    assert.equal(init.redirect, "error");
    assert.equal(JSON.parse(init.body).width, 768);
    return { ok: true, json: async () => ({ images: ["iVBORw0KGgo="] }) };
  };
  assert.match(
    await generateCover("春树", sizes[1], request),
    /^data:image\/png/,
  );
  await assert.rejects(generateCover("海湾", [10000, 10000], request));
  assert.equal(calls, 1);
  const row = {
    title: "书名",
    time: 1,
    url: "data:image/png;base64,iVBORw0KGgo=",
    width: 512,
    height: 768,
  };
  assert.deepEqual(readHistory(JSON.stringify([row])), [row]);
  assert.throws(() =>
    readHistory(
      JSON.stringify([{ ...row, url: "https://example.test/cover.png" }]),
    ),
  );
});
