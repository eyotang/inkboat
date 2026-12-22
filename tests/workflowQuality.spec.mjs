import test from "node:test";
import assert from "node:assert/strict";
import {
  needsRevision,
  readWorkflowAdjustment,
  readWorkflowCheck,
  validRevision,
  workflowCheck,
  workflowCheckContext,
  workflowPlotAdjustment,
  workflowQuality,
  workflowRevision,
  workflowRewrite,
} from "../src/core/workflowQuality.ts";
import { book, chapter, initial, decode } from "../src/core/library.ts";
import { createTask } from "../src/core/workflowTask.ts";
import { builtinWords } from "../src/core/lexicon.ts";
import {
  blankLedger,
  ledgerIndex,
  readLedgerResult,
} from "../src/core/storyLedger.ts";
import { digest } from "../src/exchange/archive.ts";

const hash = (text) => digest(new TextEncoder().encode(text));
const codes = (notice) => notice.details.map((issue) => issue.code);

test("篇幅阈值取整后严格判定，按原版统计非空白 UTF-16 字符", () => {
  assert.deepEqual(codes(workflowQuality("雨".repeat(5), 10)), [
    "word_count_low",
  ]);
  assert.equal(workflowQuality("雨".repeat(6), 10).requiresAction, false);
  assert.deepEqual(codes(workflowQuality("雨".repeat(17), 10)), []);
  const long = workflowQuality("雨".repeat(18), 10);
  assert.deepEqual(codes(long), ["word_count_high"]);
  assert.equal(long.requiresAction, false);
  assert.equal(workflowQuality(" \r\n 小 船 🛶！\t", 0).wordCount, 5);
  assert.deepEqual(codes(workflowQuality("", 0)), []);
  const short = workflowQuality("山路", 3000);
  assert.equal(short.requiresAction, true);
  assert.deepEqual(short.details[0].metrics, {
    wordCount: 2,
    targetWords: 3000,
  });
  assert.match(short.summary, /1 项待确认/);
  assert.match(short.issues[0], /重写本章/);
});

test("整段重复按不同段落计数，最多三条短摘录，相邻同首仅作建议", () => {
  const short = "河".repeat(15);
  const adjacent = workflowQuality([short, "", short].join("\n"), 0);
  assert.deepEqual(codes(adjacent), ["style.repeat_head"]);
  assert.equal(adjacent.requiresAction, false);
  assert.deepEqual(adjacent.details[0].paragraphs, [1]);
  const parts = [
    "风".repeat(61),
    "雪".repeat(16),
    "月".repeat(17),
    "树".repeat(18),
  ];
  const text = [...parts, ...parts.map((x) => " " + x + " "), parts[0]].join(
    "\r\n",
  );
  const result = workflowQuality(text, 0);
  assert.equal(result.requiresAction, true);
  assert.match(result.details[0].message, /4 处/);
  assert.deepEqual(result.details[0].quotes, [
    "风".repeat(60) + "…",
    ...parts.slice(1, 3),
  ]);
  assert.equal(workflowQuality(parts.join("\n"), 0).requiresAction, false);
});

test("敏感词按不重叠次数与词库启用状态统计，展示前五词和前三处摘录", () => {
  const builtin = builtinWords[0].word;
  const text =
    builtin + "风风风、海船、星星、密信、月亮、蓝鲸、渡口、渡口、渡口";
  assert.ok(workflowQuality(text, 0).issues[0].includes(builtin));
  const prefs = {
    terms: "风风 海船 星星 密信 月亮 蓝鲸 渡口 渡口",
    termTypes: {},
    disabledTerms: [builtin, "星星"],
  };
  const result = workflowQuality(text, 0, prefs);
  assert.equal(result.requiresAction, false);
  assert.deepEqual(codes(result), ["sensitive_words"]);
  const issue = result.details[0];
  assert.match(issue.message, /命中本地敏感词 8 处：渡口×3/);
  assert.equal(issue.message.split("×").length - 1, 5);
  assert.ok(
    !issue.message.includes("星星") && !issue.message.includes(builtin),
  );
  assert.equal(issue.quotes.length, 3);
});

test("核对仅在正文及对照资料足够时发起，可覆盖原版场景提示词", () => {
  const draft = "星".repeat(40);
  assert.equal(workflowCheck(draft, {}), "");
  assert.equal(workflowCheck("星".repeat(39), { rules: "不能写回忆" }), "");
  assert.equal(workflowCheck(draft, { rules: " \n " }), "");
  const prompt = workflowCheck(
    draft,
    {
      previousTail: "前文",
      state: "状态",
      characters: "角色",
      rules: "写作规则",
    },
    {
      "draft-guard.reviewSystem": { text: "审稿员", temperature: 0.2 },
      "draft-guard.reviewTask": { text: "开始核对" },
    },
  );
  assert.match(prompt, /^审稿员/);
  assert.match(prompt, /【本书规则】\n写作规则/);
  assert.match(prompt, /【已知状态（截至草稿之前）】\n状态/);
  assert.match(prompt, /【前文结尾】\n前文/);
  assert.match(prompt, /【任务】开始核对$/);
});

test("审稿按严重性排序且只保留可回查引文，低级问题不触发修订", () => {
  const raw = {
    issues: [
      { type: "rule", severity: "medium", text: "语态变化", quote: "风停了" },
      {
        type: "name",
        severity: "high",
        text: "角色混淆",
        quote: "“云先生”",
        suggestion: "改用云夫人",
      },
      {
        type: "unknown",
        severity: "urgent",
        text: "待核对",
        quote: "没有这句话",
      },
      { text: "  " },
    ],
  };
  const result = readWorkflowCheck(
    "<think>演算</think>\n```json\n" + JSON.stringify(raw) + "\n```",
    "云 先生说，风停了。",
  );
  assert.deepEqual(
    result.map((x) => x.severity),
    ["high", "medium", "low"],
  );
  assert.equal(result[0].quote, "“云先生”");
  assert.equal(result[2].type, "other");
  assert.equal(result[2].quote, "");
  assert.equal(needsRevision(result), true);
  assert.equal(needsRevision(result.slice(1)), true);
  assert.equal(needsRevision(result.slice(2)), false);
  assert.equal(needsRevision([]), false);
  const check = workflowQuality("云先生说，风停了。", 0, undefined, result);
  assert.equal(check.requiresAction, false);
  assert.deepEqual(codes(check), [
    "critic_name",
    "critic_rule",
    "critic_other",
  ]);
  assert.match(check.issues[0], /改用云夫人/);
  assert.doesNotMatch(check.issues.join("\n"), /没有这句话/);
  assert.throws(() => readWorkflowCheck('{"issues":[]', ""));
  assert.throws(() => readWorkflowCheck('{"issues":null}', ""));
});

test("审稿上限、单次修订长度保护与修订后本地重检", () => {
  const draft = "云".repeat(100);
  const issues = readWorkflowCheck(
    JSON.stringify({
      issues: Array(12).fill({
        type: "timeline",
        severity: "high",
        text: "警".repeat(250),
        suggestion: "改".repeat(400),
        quote: "云",
      }),
    }),
    draft,
  );
  assert.equal(issues.length, 8);
  assert.equal(issues[0].text.length, 200);
  assert.equal(issues[0].suggestion.length, 300);
  const prompt = workflowRevision(draft, issues, {
    rules: "叙事不跳时",
    previousTail: "上章",
    characters: "无关文本",
  });
  assert.match(prompt, /问题涉及的地方/);
  assert.match(prompt, /\[high\/timeline\]/);
  assert.match(prompt, /叙事不跳时/);
  assert.doesNotMatch(prompt, /无关文本/);
  for (const count of [0, 59, 161])
    assert.equal(validRevision(draft, "水".repeat(count)), false);
  for (const count of [60, 160])
    assert.equal(validRevision(draft, "水".repeat(count) + "\n"), true);
  const revised = ["水".repeat(40), "水".repeat(40)].join("\n");
  assert.equal(validRevision(draft, revised), true);
  const recheck = workflowQuality(revised, 100);
  assert.equal(recheck.requiresAction, true);
  assert.ok(codes(recheck).includes("paragraph_repeat"));
  assert.equal(
    codes(recheck).some((code) => code.startsWith("critic_")),
    false,
  );
});

test("重写意见与换剧情章纲分别截取 4000、2000 字底稿，按原版槽位替换", () => {
  const base = "底".repeat(2000) + "次" + "字".repeat(1999) + "尾";
  const rewrite = workflowRewrite(
    base,
    { issues: ["篇幅不足"], summary: "审阅" },
    "换一个动作",
    {
      "workflow-writer.rewriteNote": { text: "反馈 {{要求}}" },
    },
  );
  assert.ok(rewrite.includes("次"));
  assert.ok(!rewrite.includes("尾"));
  assert.match(rewrite, /反馈 篇幅不足\n换一个动作/);
  const plot = workflowPlotAdjustment("海边", base, "", {
    "workflow-writer.plotRewriteTask": { text: "另拟章纲" },
  });
  assert.ok(!plot.includes("次"));
  assert.match(plot, /《海边》/);
  assert.match(plot, /换一个更有张力/);
  assert.match(plot, /另拟章纲$/);
  const single = workflowPlotAdjustment("海边", base, "重做结尾", undefined, {
    chapterNo: 7,
    summary: "潮来前灭灯",
  });
  assert.match(single, /第7章《海边》：潮来前灭灯/);
  assert.match(single, /重做结尾/);
  const heading = readWorkflowAdjustment(
    '{"title":" 海岸线 ","summary":" 新剧情 ","ignored":"不是正文"}',
  );
  assert.deepEqual(heading, { title: "海岸线", summary: "新剧情" });
  for (const raw of [
    "[]",
    '{"title":"甲"}',
    '{"title":"甲","summary":[]}',
    '{"title":"甲\\n乙","summary":"正文"}',
    '{"title":"甲","summary":"  "}',
  ]) {
    assert.throws(() => readWorkflowAdjustment(raw));
  }
});

test("质检摘录及改稿底稿截断时保留完整字符", () => {
  const edge = (n) => "灯".repeat(n - 1) + "🌙";
  const result = workflowQuality(edge(60) + "\n" + edge(60), 0);
  assert.equal(result.details[0].quotes[0], "灯".repeat(59) + "…");
  const report = readWorkflowCheck(
    JSON.stringify({ issues: [{ text: edge(200), suggestion: edge(300) }] }),
    "草稿",
  );
  for (const part of [
    report[0].text,
    report[0].suggestion,
    workflowPlotAdjustment("月", edge(2000), ""),
    workflowRewrite(edge(4000), { issues: [], summary: "" }),
  ]) {
    assert.equal(
      part,
      new TextDecoder().decode(new TextEncoder().encode(part)),
    );
  }
});

test("核对上下文限当前作品、只读前文、排除失效/未采纳记录、隐藏待核对资料", () => {
  const owner = book(1);
  const [prior, current, later] = (owner.chapters = [
    chapter(1),
    chapter(2),
    chapter(3),
  ]);
  prior.body = "不可传的开头" + "水".repeat(600);
  current.body = "章节旧稿";
  later.body = "后文章节";
  prior.storyCorrection = { text: "手动更正", editedAt: 1 };
  later.storyCorrection = { text: "未来更正", editedAt: 2 };
  owner.prosePlan = { writingRules: "禁用第三人称" };
  owner.cards = [
    {
      kind: "角色",
      title: "楼明",
      content: "学徒",
      removed: false,
      character: { aliases: ["阿明"] },
    },
    {
      kind: "角色",
      title: "关明",
      content: "巡官",
      removed: false,
      character: { aliases: ["阿明"] },
    },
    { kind: "角色", title: "楼月", content: "废稿", removed: true },
    {
      kind: "角色",
      title: "楼雨",
      content: "待核对来源",
      removed: false,
      referenceId: 3,
    },
  ];
  const draft = "阿明和楼月、楼雨、楼风在门口。";
  for (const row of ledgerIndex(owner, hash)) {
    row.chapter.storyPage = {
      stamp: row.stamp,
      editedAt: 2,
      text: readLedgerResult(
        JSON.stringify({
          ...blankLedger(),
          summary: "已核验剧情" + row.no,
          people: "楼明｜港口",
          knows: "楼明｜去路",
          opens: "线索" + row.no,
          quote: row.chapter.body.slice(-4),
        }),
        row.chapter.body,
      ),
    };
  }
  const context = workflowCheckContext(owner, current, hash, undefined, draft);
  assert.equal(context.previousTail, "水".repeat(600));
  assert.match(context.rules, /手动更正/);
  assert.match(context.rules, /禁用第三人称/);
  assert.match(context.state, /楼明.*港口/);
  assert.match(context.state, /线索1/);
  assert.match(context.characters, /有歧义/);
  assert.match(context.characters, /学徒/);
  assert.match(context.characters, /巡官/);
  assert.doesNotMatch(
    JSON.stringify(context),
    /废稿|待核对来源|章节旧稿|后文章节|未来更正|线索[23]|已核验剧情[23]|不可传的开头/,
  );
  const other = {
    kind: "角色",
    title: "楼风",
    content: "另一本书的角色",
    removed: false,
  };
  const allowed = workflowCheckContext(
    owner,
    current,
    hash,
    [...owner.cards, other],
    draft,
  );
  assert.match(allowed.characters, /待核对来源/);
  assert.doesNotMatch(allowed.characters, /另一本书的角色/);
  prior.body += "更改";
  assert.doesNotMatch(
    workflowCheckContext(owner, current, hash).state,
    /已核验剧情1|线索1|港口/,
  );
  prior.proposedPage = {
    ...prior.storyPage,
    stamp: ledgerIndex(owner, hash)[0].stamp,
  };
  assert.doesNotMatch(
    workflowCheckContext(owner, current, hash).state,
    /已核验剧情1|线索1|港口/,
  );
  assert.throws(() => workflowCheckContext(owner, chapter(1), hash));
});

test("待审问题与换剧情章纲可以随断点一起保存和重开", () => {
  const data = initial(),
    owner = data.books[0],
    c = owner.chapters[0];
  c.workflowId = "first";
  c.body = "未完的故事";
  owner.workflow = {
    ...createTask("模拟", 1),
    status: "review_required",
    currentChapterId: "first",
    checkpoint: { source: "test", text: c.body, complete: true },
    review: workflowQuality(c.body, 3000),
    plot: {
      ...readWorkflowAdjustment('{"title":"潮汐","summary":"更换走向"}'),
      version: hash(c.body),
      instruction: "增加潮汐变化",
    },
  };
  const restored = decode(JSON.stringify(data)).books[0].workflow;
  assert.deepEqual(restored.review.issues, owner.workflow.review.issues);
  assert.match(restored.review.summary, /待确认/);
  assert.equal(restored.checkpoint.text, c.body);
  assert.deepEqual(restored.plot, owner.workflow.plot);
  delete owner.workflow.plot.version;
  assert.throws(() => decode(JSON.stringify(data)), /自动生文断点无效/);
});
