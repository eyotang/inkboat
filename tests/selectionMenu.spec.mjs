import assert from "node:assert/strict";
import test from "node:test";
import {
  selectionPlacement,
  plainBox,
} from "../src/core/selectionPlacement.ts";
import { inlinePrompt } from "../src/core/prompts/inlineRewrite.ts";
import { slotKey } from "../src/core/prompts/catalog.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";
import { chapter, rewriteFormat } from "../src/core/library.ts";
const frame = { left: 562, top: 83, height: 716, width: 607 };
const at = (x, y) => ({ x, y, height: 19 });
const place = (first, last, height = 38, width = 239) =>
  selectionPlacement(frame, { first, last }, { width, height }, 1512);
test("划词框按首尾中点居中，展开选项后整组翻转，滚出页面时隐藏", () => {
  const first = at(32, 121),
    last = at(234, 121);
  const pill = place(first, last);
  assert.equal(pill.above, true);
  assert.equal(pill.left + 119.5, 133);
  assert.equal(pill.top + 38 + 10, frame.top + 121);
  assert.equal(place(first, last, 194, 360).above, true);
  const list = place(first, last, 274);
  assert.equal(list.above, false);
  assert.equal(list.top, frame.top + 121 + 19 + 10);
  assert.equal(place(at(20, -100), at(30, -30)).visible, false);
  assert.equal(place(at(20, 680), at(30, 685)).visible, false);
  assert.equal(place(at(20, -80), at(125, 140)).visible, true);
});
test("跨行选区和视口边缘均不溢出，反向纯文本选择沿用实际锚点", () => {
  const first = at(100, 32),
    last = at(40, 160);
  assert.deepEqual(
    plainBox("风雨\n江南", 0, 5, first, { at: 5, point: last }, 300, 15),
    { first, last },
  );
  const r = place(first, last, 136);
  assert.equal(r.left + 119.5, 70);
  assert.equal(r.top, frame.top + 160 + 19 + 10);
  for (const x of [-300, 0, 12, 316, 870, 1300]) {
    const a = selectionPlacement(
      { ...frame, left: x },
      { first, last },
      { width: 360, height: 280 },
      880,
    );
    assert.ok(a.left + x >= 8 && a.left + x + 360 <= 872);
  }
});
test("正文划词只带本章摘要及前后各 220 个 UTF-16 单元，边界不截半个表情", () => {
  const left = "之前🤝" + "甲".repeat(219),
    right = "乙".repeat(219) + "🌊之后";
  const range = {
    chapter: {
      title: "归来",
      prosePlan: { summary: "走出雾里", detail: "隐藏" },
    },
    body: left + "远帆" + right,
    start: left.length,
    end: left.length + 2,
  };
  for (const [action, key] of [
    ["润色", "polish"],
    ["扩写", "expand"],
    ["纠错", "fix"],
    [{ action: "deai" }, "deai"],
    [{ action: "voice", name: "贺", voice: "轻声" }, "voice"],
    [{ action: "custom", instruction: "凝练" }, "custom"],
  ]) {
    const { input, options } = inlinePrompt(undefined, action, range);
    assert.ok(input.isWellFormed());
    assert.doesNotMatch(input, /隐藏|之前|之后|🤝|🌊/u);
    assert.ok(
      input.includes("甲".repeat(219)) && input.includes("乙".repeat(219)),
    );
    assert.ok(input.endsWith("【选中文本】\n远帆"));
    assert.equal(
      options.temperature,
      resolvePrompt({}, "editor-selection", key).temperature,
    );
    assert.ok(
      options.system.endsWith(
        resolvePrompt({}, "editor-selection", "system").text,
      ),
    );
  }
});
test("零温度和指令覆盖用于原生流式改写，人物与指令按单次渲染", () => {
  const edits = {
    [slotKey("editor-selection", "custom")]: {
      text: "仅按{{指令}}处理",
      temperature: 0,
    },
  };
  const { options } = inlinePrompt(
    edits,
    { action: "custom", instruction: "使用 {{人物}} 的语气" },
    { body: "窗", start: 0, end: 1, chapter: { title: "" } },
  );
  assert.equal(options.temperature, 0);
  assert.ok(options.system.startsWith("仅按使用 {{人物}} 的语气处理"));
});
test("改写用明确选区定位重复字，首次样式不泄漏至相邻标记，不支持的结构不降级", () => {
  const c = chapter(1);
  c.body = "甲甲甲";
  c.rich = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: ["bold", "italic", "underline"].map((type) => ({
          type: "text",
          text: "甲",
          marks: [{ type }],
        })),
      },
    ],
  };
  c.formatted = { body: c.body, doc: c.rich };
  const next = rewriteFormat(c, 1, 2, "甲甲");
  assert.deepEqual(
    next.content[0].content.map((run) => [run.text, run.marks[0].type]),
    [
      ["甲", "bold"],
      ["甲甲", "italic"],
      ["甲", "underline"],
    ],
  );
  assert.equal(c.rich.content[0].content[1].text, "甲");
  c.formatted = null;
  assert.equal(rewriteFormat(c, 0, 3, "海"), null);
});
