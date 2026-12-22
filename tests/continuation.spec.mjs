import assert from "node:assert/strict";
import test from "node:test";
import { editorPrompt } from "../src/core/prompts/writing.ts";
import { completionCharacters } from "../src/core/prompts/completionCharacters.ts";
import {
  completionLayout,
  completionSite,
  throttled,
} from "../src/core/copilot.ts";

test("前文取最近两段、三句，锚点为最后两句，断句与手动快捷键区分温度", () => {
  const chapter = { title: "第2章", prosePlan: { summary: "赶在天亮前" } };
  const reply = editorPrompt(
    {},
    "旧段\n第一句。末班船到了！\n有人问？风还大吗",
    chapter,
    false,
  );
  assert.equal(
    reply.input,
    "【本章】第2章\n【本章目标】赶在天亮前\n【场景锚点】有人问？ 风还大吗\n【前文】\n末班船到了！ 有人问？ 风还大吗\n从前文的断点处直接继续。",
  );
  assert.equal(reply.options.temperature, 0.3);
  assert.equal(
    editorPrompt({}, "即将靠岸。", chapter, false).options.temperature,
    0.8,
  );
  assert.equal(
    editorPrompt({}, "即将靠岸", chapter, true).options.temperature,
    0.8,
  );
  assert.equal(editorPrompt({}, " \n", chapter, true), undefined);
  const long = editorPrompt(
    {},
    "不带上段\n😀" + "灯".repeat(219),
    chapter,
    true,
  );
  assert.ok(!long.input.includes("不带上段"));
  assert.ok(long.input.isWellFormed());
  assert.equal(long.input.split("【前文】\n")[1].split("\n")[0].length, 219);
  assert.equal(long.input.split("【场景锚点】")[1].split("\n")[0].length, 160);
});
test("续写角色只带命中者，共用别名保留歧义，排除回收站和设定", () => {
  const card = (title, id) => ({
    title,
    materialId: id,
    kind: "角色",
    character: {
      aliases: ["船长"],
      appearance: "黑帽",
      background: "夜".repeat(1500),
    },
  });
  const cast = [
    card("林澈", 12),
    card("沈川", 13),
    { ...card("秘密甲", 16), removed: true },
    { ...card("秘密乙", 17), kind: "设定" },
    { title: "秘密丙", kind: "角色" },
  ];
  const text = completionCharacters(cast, "船长说。");
  assert.match(text, /有歧义/);
  assert.match(text, /林澈（角色 12）/);
  assert.match(text, /沈川（角色 13）/);
  assert.match(text, /黑帽/);
  assert.doesNotMatch(text, /秘密/);
  assert.ok(text.length < 1500);
  assert.equal(completionCharacters(cast, "路人"), "");
});
test("建议跨行保留换行与完整 Unicode，章末空间不足改用可滚动预览", () => {
  const point = { x: 300, y: 160, height: 29 },
    frame = { width: 607, height: 747 },
    output = "船靠岸。\n" + "灯".repeat(45) + "👩‍🚀";
  const fit = completionLayout(point, frame, 16, output, 29);
  assert.equal(fit.first, "船靠岸。");
  assert.equal(fit.rest, output.split("\n")[1]);
  assert.equal(fit.text, output);
  assert.equal(fit.scroll, false);
  const overflow = completionLayout(
    { ...point, y: 715 },
    frame,
    16,
    output,
    29,
  );
  assert.equal(overflow.scroll, true);
  assert.equal(overflow.text, output);
  assert.ok(overflow.y + overflow.height <= frame.height);
  assert.equal(
    completionLayout({ ...point, y: 740 }, frame, 16, output, 29),
    undefined,
  );
});

test("补全要求当前段结束，后续只含空段、全角空格和不换行空格", () => {
  const prefix = "潮声🌊停了。";
  for (const rest of ["", "\n", "\n\n　 \u00a0", "\n\t\n"]) {
    assert.equal(completionSite(prefix + rest, prefix.length), true);
  }
  for (const rest of [" ", "　\n", "\n后来", "\n　\n尾声", "没停"]) {
    assert.equal(completionSite(prefix + rest, prefix.length), false);
  }
  assert.equal(completionSite(prefix, -1), false);
  assert.equal(completionSite(prefix, prefix.length + 1), false);
});
test("限流响应和任务占满暂停自动补全，普通连接故障不触发一分钟冷却", () => {
  for (const message of [
    "请求频繁",
    "当前任务较多",
    "Too Many Requests",
    "rate limit exceeded",
  ]) {
    assert.equal(throttled({ msg: message }), true);
    assert.equal(throttled(Error(message)), true);
  }
  assert.equal(throttled(Error("连接超时")), false);
});
