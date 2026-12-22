import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalModel,
  profileError,
  readProfiles,
  validModel,
  modelCode,
} from "../src/core/modelProfiles.ts";
import { generation } from "../src/services/compatible.ts";

const sample = {
  code: "fixture",
  name: "创作",
  enabled: true,
  wait: 300,
  parameters: {
    context: 8192,
    output: 256,
    temperature: 0,
    think: false,
    topP: 0.5,
  },
};
test("本机与兼容模型代码独立，拒绝空值、伪造远程标识、重复和多义标识", () => {
  assert.equal(modelCode("fixture", true), "[v1] fixture");
  assert.equal(modelCode("[v1] fixture", false), "fixture");
  assert.equal(canonicalModel("  [v1]    fixture  "), "[v1] fixture");
  for (const code of [
    "",
    "[v1]",
    "[v1]   ",
    "[v1] [v1] fixture",
    "[v1]\tfixture",
    "https://example.org",
    "fake-cloud",
    "a\rb",
  ])
    assert.equal(validModel(code), false, code);
  assert.deepEqual(readProfiles(null), []);
  assert.deepEqual(readProfiles(JSON.stringify([sample])), [sample]);
  assert.throws(() => readProfiles(JSON.stringify([sample, sample])));
  for (const data of ["", "{}", "[null]", "false"])
    assert.throws(() => readProfiles(data));
  for (const patch of [
    { code: "  fixture" },
    { code: "[v1]  fixture", parameters: {} },
    { code: "[v1] [远程:deepseek] fixture" },
    { code: "[远程:unknown] fixture" },
    { name: " " },
    { enabled: "yes" },
    { wait: 100 },
    { extra: 0 },
    { parameters: [] },
  ])
    assert.ok(profileError({ ...sample, ...patch }));
});
test("生成及流式调用按本机协议分别编码，保留关值与零温度，不泄漏其他参数", () => {
  for (const stream of [true, false]) {
    const native = generation("fixture", "问题", stream, sample.parameters);
    assert.equal(native.url, "http://127.0.0.1:11434/api/generate");
    assert.deepEqual(JSON.parse(native.body), {
      model: "fixture",
      prompt: "问题",
      stream,
      think: false,
      options: { temperature: 0, num_ctx: 8192, num_predict: 256, top_p: 0.5 },
    });
    const compatible = generation("[v1] fixture", "问题", stream, {
      temperature: 0,
      output: 256,
      topP: 0.5,
    });
    assert.equal(compatible.url, "http://127.0.0.1:11434/v1/chat/completions");
    assert.deepEqual(JSON.parse(compatible.body), {
      model: "fixture",
      messages: [{ role: "user", content: "问题" }],
      stream,
      temperature: 0,
      max_tokens: 256,
      top_p: 0.5,
    });
    assert.deepEqual(JSON.parse(generation("fixture", "问题", stream).body), {
      model: "fixture",
      prompt: "问题",
      stream,
    });
  }
});
test("无效参数在产生请求前被拒绝", () => {
  for (const params of [
    { context: 100 },
    { context: 4096, output: 4097 },
    { output: 127 },
    { temperature: -1 },
    { temperature: NaN },
    { temperature: 2.1 },
    { topP: 0 },
    { topP: 1.1 },
    { think: 0 },
    { unsupported: true },
  ])
    assert.throws(() => generation("fixture", "", false, params));
  for (const params of [
    { context: 100 },
    { think: "off" },
    { context: 2048, output: 4096 },
  ])
    assert.throws(() => generation("[v1] fixture", "", false, params));
  assert.equal(profileError({ ...sample, code: "[v1] fixture" }), "");
  const compatible = JSON.parse(
    generation("[v1] fixture", "合法参数", false, {
      context: 2048,
      think: false,
    }).body,
  );
  assert.equal(compatible.reasoning_effort, "none");
  assert.equal(compatible.num_ctx, undefined);
});
