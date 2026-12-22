import test from "node:test";
import assert from "node:assert/strict";
import { factText, storyFactSettings } from "../src/core/storyFacts.ts";
import {
  blankLedger,
  ledgerPrompt,
  readLedgerResult,
} from "../src/core/storyLedger.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";

const row = {
  no: 3,
  chapter: {
    title: "进港",
    body: "顾安站在灯塔旁。他把写有船名的旧票交给了哥哥。哥哥说，船名其实是个地名。",
  },
};
const system = resolvePrompt(undefined, "story-facts", "system");
const custom = storyFactSettings({
  "story-facts.system": { text: "原文优先", temperature: 0 },
  "story-facts.task": { text: "只整理港口事实" },
});
const event = {
  kind: "event",
  text: "顾安交出票据",
  quote: "旧票交给了哥哥",
  confidence: 0.9,
};

test("默认与只改采样均保留旧账本协议，提示词和温度互不覆盖", () => {
  const plain = ledgerPrompt(row);
  for (const [edits, expected] of [
    [{}, undefined],
    [
      {
        "story-facts.system": {
          text: system.text,
          temperature: system.temperature,
        },
      },
      undefined,
    ],
    [{ "story-facts.system": { text: system.text, temperature: 0 } }, 0],
  ]) {
    const settings = storyFactSettings(edits);
    assert.equal(settings.temperature, expected);
    assert.equal(ledgerPrompt(row, settings), plain);
    assert.throws(() =>
      readLedgerResult(
        JSON.stringify({ facts: [event] }),
        row.chapter.body,
        settings,
      ),
    );
  }
  const taskOnly = storyFactSettings({
    "story-facts.task": { text: "只列状态" },
  });
  assert.equal(taskOnly.temperature, 0.2);
  assert.ok(ledgerPrompt(row, taskOnly).startsWith(system.text));
  assert.match(ledgerPrompt(row, taskOnly), /只列状态/);
  assert.match(ledgerPrompt(row, custom), /原文优先/);
  assert.match(ledgerPrompt(row, custom), /只整理港口事实/);
  assert.equal(custom.temperature, 0);
});

test("原版五类 facts 转为本地可核对候选，聚合人物近况，不猜测旧伏笔编号", () => {
  const facts = [
    event,
    {
      kind: "state",
      text: "顾安在灯塔旁",
      subject: "顾安",
      predicate: "位置",
      object: "灯塔旁",
      quote: "顾安站在灯塔旁",
    },
    {
      kind: "relation",
      text: "顾安有个哥哥",
      subject: "顾安",
      predicate: "关系",
      object: "有兄长",
      quote: "旧票交给了哥哥",
    },
    { kind: "foreshadow", text: "旧票上的船名", quote: "写有船名的旧票" },
    {
      kind: "payoff",
      text: "船名即地名",
      quote: "船名其实是个地名",
      refId: 999,
    },
  ];
  const page = readLedgerResult(
    "```json\n" + JSON.stringify({ facts }) + "\n```",
    row.chapter.body,
    custom,
  );
  assert.equal(page.summary, "顾安交出票据");
  assert.equal(page.people, "顾安｜位置：灯塔旁、关系：有兄长");
  assert.equal(page.opens, "旧票上的船名");
  assert.equal(page.closes, "");
  assert.equal(page.knows, "");
  assert.equal(page.unaware, "");
  assert.equal(page.facts, facts.map((f) => f.text).join("\n"));
  assert.equal(page.quote.split("\n").length, 4);
  const legacy = { ...blankLedger(), summary: "仍可确认旧回复", quote: "灯塔" };
  assert.deepEqual(
    readLedgerResult(JSON.stringify(legacy), row.chapter.body, custom),
    legacy,
  );
});

test("不接收缺引文、越界置信度、错类型、伪证和超量事实，任何一条错误即整份拒绝", () => {
  for (const bad of [
    { quote: "虚构引文" },
    { quote: "" },
    { text: " " },
    { text: "甲".repeat(41) },
    { kind: "invented" },
    { kind: "state" },
    { confidence: 1.1 },
    { confidence: "0.9" },
    {
      kind: "relation",
      subject: "顾安\n哥哥",
      predicate: "关系",
      object: "兄弟",
    },
  ])
    assert.throws(() =>
      readLedgerResult(
        JSON.stringify({ facts: [event, { ...event, ...bad }] }),
        row.chapter.body,
        custom,
      ),
    );
  for (const facts of [[], Array(21).fill(event), ["未知"], [null]]) {
    assert.throws(() =>
      readLedgerResult(JSON.stringify({ facts }), row.chapter.body, custom),
    );
  }
});

test("自定义整理按砚舟上限取 2 万字符，截断不切开代理对，不接受未发送段落的引文", () => {
  const body = "海".repeat(19999) + "🌊尾段证据";
  const excerpt = factText(body);
  assert.equal(excerpt, "海".repeat(19999));
  const chapter = { ...row.chapter, body };
  const prompt = ledgerPrompt({ ...row, chapter }, custom);
  assert.match(prompt, /正文过长/);
  assert.doesNotMatch(prompt, /尾段证据|[\uD800-\uDFFF]/);
  assert.throws(() =>
    readLedgerResult(
      JSON.stringify({ facts: [{ ...event, quote: "尾段证据" }] }),
      body,
      custom,
    ),
  );
  assert.throws(() =>
    readLedgerResult(
      JSON.stringify({ ...blankLedger(), summary: "过长", quote: "尾段证据" }),
      body,
      custom,
    ),
  );
});
