import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detailInput,
  fillSettings,
  ideaInput,
  newPlan,
  revisionInput,
} from "../src/core/plans.ts";
import { parseOutline } from "../src/core/planOutline.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";
import { wizardOutput, wizardRequest } from "../src/core/workflowWizard.ts";

const wizard = (...pairs) =>
  Object.fromEntries(
    pairs.map(([key, text]) => ["workflow-wizard." + key, { text }]),
  );
const draft = (step) => ({
  ...newPlan("fixture"),
  step,
  direction: "旧港",
  idea: "旅人和船票",
  outline: "候潮\n归港",
  settings: "世界背景：轮渡",
  characters: "角色姓名：顾安",
  coreSetting: "潮汐决定船期",
});
const defaults = (key) => resolvePrompt(undefined, "workflow-wizard", key).text;
const setting = {
  worldCards: [{ title: "灯塔", content: "入夜亮灯" }],
  core: { mechanics: { intro: "流速随潮水变化" } },
  characters: [{ name: "沈青", identity: "航海士" }],
  storylines: [{ title: "失船", keyEvent: "找到旧船票" }],
};

test("无关提示词、写回默认文案和旧草稿均沿用原预览、返回格式", () => {
  const p = draft(0);
  const edits = wizard(
    ["ideaShape", defaults("ideaShape")],
    ["settingTask", defaults("settingTask")],
    ["outlineTask", defaults("outlineTask")],
  );
  edits["workflow-writer.planTask"] = {
    text: "从 {{起始章号}} 开始，共 {{数量}} 章",
  };
  for (const a of ["generate", "random", "expand", "optimize"]) {
    const req = wizardRequest(p, edits, a);
    assert.equal(req.input, ideaInput(p, a));
    assert.equal(wizardOutput(req, "原文"), "原文");
  }
  for (const step of [2, 3]) {
    const p = draft(step);
    const field = step === 3 ? "characters" : undefined;
    for (const note of [undefined, "更换人物"]) {
      const req = wizardRequest(p, edits, undefined, field, note);
      assert.equal(req.input, revisionInput(p, field, note));
      assert.equal(req.json, undefined);
    }
  }
  const step = draft(3);
  assert.equal(wizardRequest(step, edits, "details").input, detailInput(step));
});

test("向导的灵感任务按操作选择，输入范围仍限可见的创作方向和灵感", () => {
  const p = draft(0);
  p.sellingPoint = "先前保存的卖点";
  const edits = wizard(
    ["inspirationExpand", "展开船票。"],
    ["inspirationRandom", "写一个新开头。"],
    ["inspirationBody", "只给五句话。"],
  );
  for (const action of ["generate", "expand", "random", "optimize"]) {
    const req = wizardRequest(p, edits, action);
    assert.match(req.input, /只给五句话。/);
    assert.equal(req.input.includes("展开船票。"), action === "expand");
    assert.equal(req.input.includes("写一个新开头。"), action !== "expand");
    assert.equal(req.input.includes("旅人和船票"), action !== "random");
    assert.doesNotMatch(req.input, /候潮|顾安|先前保存的卖点/);
    assert.equal(
      wizardOutput(
        req,
        '<think>说明</think>\n```json\n{"ideaText":" 新灵感 "}\n```',
      ),
      "新灵感",
    );
    for (const raw of [
      "",
      "仅有正文",
      "[]",
      '{"ideaText":" "}',
      '{"ideaText":[]}',
    ])
      assert.throws(() => wizardOutput(req, raw));
  }
});

test("大纲、设定任务与 JSON 结构改动独立生效，支持额外字段和动态卷", () => {
  const p = draft(2);
  p.outline = "";
  const edits = wizard(
    ["outlineTask", "按季节分卷"],
    ["settingTask", "港口题材，先写风俗"],
    [
      "outlineShape",
      '{"title":"春潮","volumes":[{"title":"春","chapterCount":10}],"custom":true}',
    ],
    ["settingShape", JSON.stringify(setting)],
  );
  const outline = wizardRequest(p, edits);
  assert.match(outline.input, /按季节分卷/);
  assert.match(outline.input, /"custom":true/);
  assert.doesNotMatch(outline.input, /先写风俗|入夜亮灯/);
  assert.match(outline.input, /每卷填写正整数 chapterCount/);
  p.outline = wizardOutput(outline, edits["workflow-wizard.outlineShape"].text);
  assert.equal(parseOutline(p.outline).volumes[0].chapterCount, 10);
  const blank = {
    ...newPlan("fixture"),
    step: 3,
    idea: p.idea,
    outline: p.outline,
  };
  const settings = wizardRequest(blank, edits);
  assert.match(settings.input, /先写风俗/);
  assert.match(settings.input, /入夜亮灯/);
  assert.match(settings.input, /春潮/);
  assert.doesNotMatch(settings.input, /按季节分卷/);
  fillSettings(blank, wizardOutput(settings, JSON.stringify(setting)));
  assert.match(blank.characters, /航海士/);
  assert.match(blank.storylines, /找到旧船票/);
  assert.match(blank.coreSetting, /流速随潮水变化/);
  assert.match(blank.settings, /入夜亮灯/);
  assert.throws(() => wizardOutput(settings, '{"characters":[]}'));
});

test("已有内容采用定制调整规则，直接重新生成按范围使用默认要求，显式指令优先", () => {
  const edits = wizard(
    ["outlineAdjustNote", "保留卷数"],
    ["outlineAdjustFallback", "改变悬念"],
    ["settingAdjustNote", "尊重港口风俗"],
    ["settingAdjustFallback", "补充身世"],
  );
  for (const [step, selected, rule, fallback, current] of [
    [2, undefined, "保留卷数", "改变悬念", "归港"],
    [3, "characters", "尊重港口风俗", "补充身世", "角色姓名：顾安"],
  ]) {
    const p = draft(step);
    const direct = wizardRequest(p, edits, undefined, selected);
    assert.ok(direct.input.includes(current));
    assert.ok(direct.input.includes(rule));
    assert.ok(direct.input.includes(fallback));
    const explicit = wizardRequest(p, edits, undefined, selected, "加强动机");
    assert.ok(explicit.input.includes(rule));
    assert.ok(explicit.input.includes("加强动机"));
    assert.ok(!explicit.input.includes(fallback));
    if (step === 3) {
      assert.equal(
        wizardOutput(direct, JSON.stringify(setting)),
        "角色姓名：沈青\n身份：航海士",
      );
      assert.throws(() =>
        wizardOutput(direct, JSON.stringify({ ...setting, characters: [] })),
      );
    }
    const blank = { ...newPlan("fixture"), step };
    const first = wizardRequest(blank, edits);
    assert.equal(first.input, revisionInput(blank));
    assert.equal(first.json, undefined);
  }
});

test("无效提示模板只阻止对应步骤的预览，材料中的占位符不被再次替换", () => {
  const p = draft(2);
  for (const shape of ["{", "[]", "null", '{"volumes":[]}'])
    assert.throws(
      () => wizardRequest(p, wizard(["outlineShape", shape])),
      /结构/,
    );
  assert.throws(
    () => wizardRequest(draft(3), wizard(["settingShape", "{}"])),
    /worldCards/,
  );
  const edits = wizard(["ideaShape", "{}"]);
  assert.throws(() => wizardRequest(draft(0), edits, "random"), /ideaText/);
  assert.equal(wizardRequest(p, edits).input, revisionInput(p));
  p.idea = "作者输入 {{JSON形状}}";
  const custom = {
    "structured-analysis.system": { text: "模板 {{JSON形状}}" },
  };
  const output = wizardRequest(p, custom);
  assert.ok(output.input.includes("模板 " + defaults("outlineShape")));
  assert.match(output.input, /作者输入 {{JSON形状}}/);
  assert.throws(
    () =>
      wizardRequest(p, { "structured-analysis.system": { text: "丢失变量" } }),
    /JSON形状/,
  );
});
