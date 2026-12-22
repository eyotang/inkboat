import test from "node:test";
import assert from "node:assert/strict";
import { scenes, slotKey } from "../src/core/prompts/catalog.ts";
import { resolvePrompt, promptOverride } from "../src/core/prompts/resolve.ts";
import {
  completionPrompt,
  sectionPrompt,
  selectionPrompt,
  toolPrompt,
} from "../src/core/prompts/writing.ts";
import { profileDefaults, introRequest } from "../src/core/bookProfile.ts";
import { referencePrompt } from "../src/core/referenceTreeText.ts";
import { lorePrompt } from "../src/core/writingLore.ts";

test("17 个场景 110 段均可解析，保留默认文本和温度，修改不串段", () => {
  const seen = new Set();
  assert.equal(scenes.length, 17);
  for (const { id, slots } of scenes)
    for (const { key, defaultText, defaultTemperature, variables } of slots) {
      const full = slotKey(id, key);
      assert.equal(seen.has(full), false);
      seen.add(full);
      const original = { text: defaultText, temperature: defaultTemperature };
      assert.deepEqual(resolvePrompt(undefined, id, key), {
        ...original,
        custom: false,
      });
      assert.equal(promptOverride({}, id, key), undefined);
      assert.equal(promptOverride({ [full]: original }, id, key), undefined);
      const edit = {
        text: "新词" + defaultText,
        temperature: defaultTemperature === undefined ? undefined : 0,
      };
      const values = Object.fromEntries(
        (variables ?? []).map((k) => [k, "替换_" + k]),
      );
      const next = promptOverride({ [full]: edit }, id, key, values);
      assert.equal(next.temperature, edit.temperature);
      assert.equal(next.text.startsWith("新词"), true);
      assert.equal(next.custom, true);
      for (const v of Object.values(values)) assert.ok(next.text.includes(v));
      assert.deepEqual(resolvePrompt(undefined, id, key), {
        ...original,
        custom: false,
      });
    }
  assert.equal(seen.size, 110);
});
test("变量缺失、未知段和异常温度拒绝，变量内容不递归替换", () => {
  const edit = {
    "editor-selection.voice": { text: "{{人物}}用{{口吻}}", temperature: 0 },
  };
  assert.equal(
    resolvePrompt(edit, "editor-selection", "voice", {
      人物: "A{{口吻}}",
      口吻: "B",
    }).text,
    "A{{口吻}}用B",
  );
  assert.throws(
    () => resolvePrompt(edit, "editor-selection", "voice", { 人物: "A" }),
    /缺少提示词变量/,
  );
  assert.throws(() => resolvePrompt({}, "x", "y"), /未知提示词段/);
  assert.throws(
    () =>
      selectionPrompt(
        { "editor-selection.fix": { text: "fix", temperature: 5 } },
        "纠错",
      ),
    /温度/,
  );
  assert.throws(
    () =>
      resolvePrompt(
        { "editor-selection.voice": { text: "{{人物}}", temperature: 0 } },
        "editor-selection",
        "voice",
      ),
    /请保留变量/,
  );
});
test("划词、去AI味、人物与自定义改写分别映射，纯自定义草稿不走改写", () => {
  const edits = { "editor-selection.system": { text: "只答正文" } };
  for (const [task, key] of [
    ["润色", "polish"],
    ["扩写", "expand"],
    ["纠错", "fix"],
  ]) {
    assert.equal(selectionPrompt({}, task), undefined);
    const s = selectionPrompt(
      { ...edits, ["editor-selection." + key]: { text: key, temperature: 0 } },
      task,
    );
    assert.equal(s.system, key + "\n\n只答正文");
    assert.equal(s.temperature, 0);
  }
  assert.equal(selectionPrompt(edits, "自定义"), undefined);
  for (const [mode, message, want] of [
    [{ action: "deai" }, "减少陈词", "减少陈词"],
    [
      { action: "voice", name: "船长", voice: "短句" },
      "{{人物}}说{{口吻}}",
      "船长说短句",
    ],
    [{ action: "custom", instruction: "用雨景" }, "据{{指令}}", "据用雨景"],
  ]) {
    const s = selectionPrompt(
      {
        ...edits,
        ["editor-selection." + mode.action]: { text: message, temperature: 0 },
      },
      "自定义",
      mode,
    );
    assert.equal(s.system, want + "\n\n只答正文");
    assert.equal(s.temperature, 0);
  }
});
test("续写按末尾标点或手动下一拍分流，未改动不覆盖模型设置", () => {
  const edits = {
    "editor-autocomplete.system": { text: "连贯" },
    "editor-autocomplete.inline": { text: "短句", temperature: 0 },
    "editor-autocomplete.nextBeat": { text: "整拍", temperature: 0.2 },
  };
  assert.equal(completionPrompt({}, "出发。"), undefined);
  assert.equal(completionPrompt(edits, "出发，").options.temperature, 0);
  assert.equal(completionPrompt(edits, "出发，").options.system, "连贯\n短句");
  assert.equal(
    completionPrompt(edits, "出发，", true).options.system,
    "连贯\n整拍",
  );
  for (const mark of "。！？!?；;")
    assert.equal(
      completionPrompt(edits, "出发" + mark + "  ").options.system,
      "连贯\n整拍",
    );
});
test("卷章指令按范围分别读取，章节 AI 润色与细纲扩充分开", () => {
  for (const [chapter, intent, key] of [
    [false, "title", "volumeName"],
    [false, "summary", "volumeSummaryPolish"],
    [true, "title", "chapterName"],
    [true, "outline", "chapterSummary"],
    [true, "expand", "chapterOutline"],
  ]) {
    const edits = { ["free-instruction." + key]: { text: key } };
    assert.equal(sectionPrompt(edits, chapter, intent).instruction, key);
    assert.equal(sectionPrompt(edits, true, "summary"), undefined);
    if (intent !== "expand")
      assert.equal(sectionPrompt({}, chapter, intent), undefined);
  }
});
test("通用取名与简介只使用给定草稿，建书生成不发送旧简介", () => {
  const edits = {
    "naming.system": { text: "取短名", temperature: 0 },
    "book-intro.system": { text: "短文" },
    "book-intro.generateTask": { text: "写开头", temperature: 0.1 },
    "book-intro.polishTask": { text: "修改开头", temperature: 0.2 },
  };
  for (const key of ["取名", "简介"])
    assert.equal(toolPrompt({}, key, "草稿"), undefined);
  assert.equal(toolPrompt(edits, "自定义", "草稿"), undefined);
  const name = toolPrompt(edits, "取名", "草稿");
  assert.equal(name.options.system, "取短名");
  assert.equal(name.options.temperature, 0);
  assert.equal(name.input, "草稿");
  const intro = toolPrompt(edits, "简介", "草稿");
  assert.equal(intro.options.system, "短文");
  assert.equal(intro.input, "【作品信息】\n草稿\n【任务】写开头");
  const profile = { ...profileDefaults(), intro: "旧简介" };
  assert.ok(introRequest("过去", profile, true, {}).messages.system);
  for (const polish of [true, false]) {
    const data = introRequest("过去", profile, polish, edits);
    assert.equal(data.messages.system, "短文");
    assert.equal(data.messages.user.includes("旧简介"), polish);
    assert.equal(data.messages.user.includes("修改开头"), polish);
    assert.equal(data.temperature, polish ? 0.2 : 0.1);
  }
});
test("角色和设定系统分离，字面量名称仅替换一次，原始 HTML 地址不进入请求", () => {
  const edits = {
    "reference-polish.settingTask": {
      text: "简写{{名称说明}}",
      temperature: 0,
    },
    "reference-polish.richTextSystem": { text: "设定" },
    "reference-polish.characterSystem": { text: "角色" },
  };
  const card = {
    kind: "设定",
    title: "江{{名称说明}}",
    content: '<p>河岸</p><img src="file:///private/example.jpg"/>',
  };
  assert.equal(referencePrompt(card, {}).messages, undefined);
  const next = referencePrompt(card, edits);
  assert.equal(next.messages.system, "设定");
  assert.equal(next.temperature, 0);
  assert.match(next.messages.user, /简写（「江{{名称说明}}」/);
  assert.doesNotMatch(next.messages.user, /file:|example\.jpg/);
  for (const key of ["appearance", "personality", "background"]) {
    const p = lorePrompt({ [key]: "该字段", voice: "私密指纹" }, key, {
      ...edits,
      ["reference-polish." + key + "Task"]: {
        text: "润色" + key,
        temperature: 0,
      },
    });
    assert.equal(p.messages.system, "角色");
    assert.equal(p.messages.user, "【原文】\n该字段\n【任务】润色" + key);
    assert.equal(p.temperature, 0);
  }
});
