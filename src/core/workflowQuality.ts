import { readJSON } from "./analysis.ts";
import { scanSensitiveText, type Lexicon } from "./lexicon.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";
import type { WorkflowNotice } from "./workflowTask.ts";

export {
  workflowCheckContext,
  type WorkflowCheckContext,
} from "./workflowCheckContext.ts";
import type { WorkflowCheckContext } from "./workflowCheckContext.ts";

const issueTypes = [
  "name",
  "state",
  "timeline",
  "logic",
  "rule",
  "other",
] as const;
const severities = ["high", "medium", "low"] as const;
export type DraftIssue = {
  type: (typeof issueTypes)[number];
  severity: (typeof severities)[number];
  text: string;
  quote: string;
  suggestion: string;
};
export type QualityIssue = {
  source: "rule" | "critic";
  code: string;
  dimension: string;
  message: string;
  severity: "high" | "low";
  blocking: boolean;
  quotes?: string[];
  paragraphs?: number[];
  fix?: string;
  metrics?: { wordCount: number; targetWords: number };
};
export type WorkflowQuality = WorkflowNotice & {
  wordCount: number;
  requiresAction: boolean;
  details: QualityIssue[];
};

// Keep the original UTF-16 length limits without cutting a character in half.
const head = (text: string, limit: number) =>
  text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
function clipQuote(text: string) {
  const value = text.trim().replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "");
  return value.length > 60 ? head(value, 60) + "…" : value;
}

function checkWords(wordCount: number, targetWords: number): QualityIssue[] {
  if (!targetWords) return [];
  const metrics = { wordCount, targetWords };
  if (wordCount < Math.round(targetWords * 0.55))
    return [
      {
        source: "rule",
        code: "word_count_low",
        dimension: "篇幅",
        severity: "high",
        blocking: true,
        metrics,
        message: `本章只有 ${wordCount} 字，明显低于目标 ${targetWords} 字，疑似生成中断或提前收尾`,
        fix: '可选择"重写本章"补足剧情，或人工补写后接受',
      },
    ];
  if (wordCount > Math.round(targetWords * 1.7))
    return [
      {
        source: "rule",
        code: "word_count_high",
        dimension: "篇幅",
        severity: "low",
        blocking: false,
        metrics,
        message: `本章 ${wordCount} 字，超出目标 ${targetWords} 字较多，节奏可能偏拖`,
      },
    ];
  return [];
}

function checkParagraphs(text: string) {
  const counts = new Map<string, number>();
  const repeated: string[] = [],
    heads: number[] = [];
  let previous = "",
    n = 0;
  for (const raw of text.split(/\n+/)) {
    const paragraph = raw.trim();
    if (!paragraph) continue;
    // The desktop quality gate counts six Unicode characters, not six UTF-16 units.
    const prefix = Array.from(paragraph.slice(0, 12)).slice(0, 6);
    const head = prefix.length === 6 ? prefix.join("") : "";
    if (head && head === previous) heads.push(n);
    previous = head;
    n++;
    if (paragraph.length < 16) continue;
    const total = (counts.get(paragraph) ?? 0) + 1;
    counts.set(paragraph, total);
    if (total === 2) repeated.push(paragraph);
  }
  const issues: QualityIssue[] = [];
  if (repeated.length)
    issues.push({
      source: "rule",
      code: "paragraph_repeat",
      dimension: "重复",
      severity: "high",
      blocking: true,
      message: `发现 ${repeated.length} 处整段重复内容，正文疑似复读`,
      quotes: repeated.slice(0, 3).map(clipQuote),
      fix: '建议"重写本章"，或手动删去重复段后接受',
    });
  if (heads.length)
    issues.push({
      source: "rule",
      code: "style.repeat_head",
      dimension: "重复",
      severity: "low",
      blocking: false,
      message: `${heads.length} 处相邻段落开头相同`,
      paragraphs: heads,
    });
  return issues;
}

function checkTerms(text: string, prefs: Lexicon): QualityIssue[] {
  const { matches, total } = scanSensitiveText(text, prefs);
  if (!total) return [];
  const top = matches.slice(0, 5);
  return [
    {
      source: "rule",
      code: "sensitive_words",
      dimension: "敏感词",
      severity: "low",
      blocking: false,
      message:
        `命中本地敏感词 ${total} 处：` +
        top.map((m) => m.word + "×" + m.count).join("、"),
      quotes: top
        .slice(0, 3)
        .map((m) =>
          clipQuote(
            text.slice(Math.max(0, m.first - 12), m.first + m.word.length + 24),
          ),
        ),
      fix: "发布前可在编辑器里用敏感词检查逐处替换",
    },
  ];
}

function feedback(issue: QualityIssue) {
  const where = issue.paragraphs?.length
    ? "第 " +
      issue.paragraphs
        .slice(0, 8)
        .map((n) => n + 1)
        .join("、") +
      " 段"
    : "";
  return [
    (issue.blocking ? "待确认" : "提示") +
      " · " +
      issue.dimension +
      " · " +
      issue.message,
    where,
    ...(issue.quotes?.map((q) => "“" + q + "”") ?? []),
    issue.fix,
  ]
    .filter(Boolean)
    .join("\n");
}

// Recheck the final chapter, never the streaming checkpoint. Supply critic
// findings only if no revision was accepted, or from a check of the new text.
export function workflowQuality(
  text: string,
  targetWords: number,
  prefs: Lexicon = { terms: "", disabledTerms: [], termTypes: {} },
  critic: readonly DraftIssue[] = [],
): WorkflowQuality {
  const wordCount = text.replace(/\s+/g, "").length;
  const paragraphs = checkParagraphs(text);
  const details: QualityIssue[] = [
    ...checkWords(wordCount, targetWords),
    ...paragraphs.filter((i) => i.blocking),
    ...checkTerms(text, prefs),
    ...paragraphs.filter((i) => !i.blocking),
    ...critic.map(
      (issue): QualityIssue => ({
        source: "critic",
        code: "critic_" + issue.type,
        dimension: "设定一致性",
        severity: issue.severity === "high" ? "high" : "low",
        blocking: false,
        message: issue.text,
        quotes: issue.quote ? [issue.quote] : [],
        ...(issue.suggestion ? { fix: issue.suggestion } : {}),
      }),
    ),
  ];
  const blocking = details.filter((i) => i.blocking).length;
  const summary = [
    wordCount + " 字",
    blocking ? blocking + " 项待确认" : "质检通过",
    details.length > blocking ? details.length - blocking + " 条建议" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    wordCount,
    requiresAction: !!blocking,
    summary,
    issues: details.map(feedback),
    details,
  };
}

function prompt(
  scene: "workflow-writer" | "draft-guard",
  key: string,
  edits?: PromptEdits,
  values?: Record<string, string>,
) {
  return resolvePrompt(edits, scene, key, values).text;
}

const block = (label: string, value?: string) =>
  value?.trim() ? "【" + label + "】\n" + value.trim() : "";
const sections = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

export function workflowCheck(
  draft: string,
  context: WorkflowCheckContext,
  edits?: PromptEdits,
) {
  const { state, characters, rules, previousTail } = context;
  if (
    draft.trim().length < 40 ||
    ![state, characters, rules, previousTail].some((v) => v?.trim())
  )
    return "";
  return sections(
    prompt("draft-guard", "reviewSystem", edits),
    block("本书规则", rules),
    block("角色资料", characters),
    block("已知状态（截至草稿之前）", state),
    block("前文结尾", previousTail),
    block("草稿", draft),
    "【任务】" + prompt("draft-guard", "reviewTask", edits),
  );
}

function response(raw: string) {
  const data = readJSON(
    raw
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/<think>[\s\S]*$/i, ""),
  );
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error("模型返回内容缺少必要字段");
  return data as Record<string, unknown>;
}
const clean = (s: unknown) => (typeof s === "string" ? s.trim() : "");
const squash = (s: string) => s.replace(/[\s“”"‘’'「」『』]/g, "");
export function readWorkflowCheck(output: string, draft: string): DraftIssue[] {
  const { issues } = response(output);
  if (!Array.isArray(issues)) throw Error("正文核对结果缺少 issues 列表");
  const text = squash(draft),
    rows: DraftIssue[] = [];
  for (const item of issues) {
    if (rows.length === 8) break;
    if (!item || typeof item !== "object" || !clean(item.text)) continue;
    const quote = clean(item.quote),
      target = squash(quote);
    rows.push({
      type: issueTypes.includes(item.type) ? item.type : "other",
      severity: severities.includes(item.severity) ? item.severity : "low",
      text: head(clean(item.text), 200),
      quote: target && text.includes(target) ? head(quote, 200) : "",
      suggestion: head(clean(item.suggestion), 300),
    });
  }
  return rows.sort(
    (a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity),
  );
}

export function needsRevision(issues: readonly DraftIssue[]) {
  return issues.some((i) => i.severity !== "low");
}
export function workflowRevision(
  draft: string,
  issues: readonly DraftIssue[],
  context: WorkflowCheckContext = {},
  edits?: PromptEdits,
) {
  const list = issues
    .map((issue, i) =>
      [
        `${i + 1}. [${issue.severity}/${issue.type}] ${issue.text}`,
        issue.quote ? "   原文：“" + issue.quote + "”" : "",
        issue.suggestion ? "   建议：" + issue.suggestion : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n");
  return sections(
    prompt("draft-guard", "reviseSystem", edits),
    block("本书规则", context.rules),
    block("前文结尾", context.previousTail),
    block("问题清单", list),
    block("草稿", draft),
    "【任务】" + prompt("draft-guard", "reviseTask", edits),
  );
}
export function validRevision(draft: string, output: string) {
  const revised = output.trim();
  const ratio = revised.length / Math.max(draft.trim().length, 1);
  return !!revised && ratio >= 0.6 && ratio <= 1.6;
}

export function workflowRewrite(
  draft: string,
  review: WorkflowNotice,
  instruction = "",
  edits?: PromptEdits,
) {
  const request = [...review.issues, instruction.trim()]
    .filter(Boolean)
    .join("\n");
  return sections(
    block("原稿（重写参考，不要照抄）", head(draft, 4000)),
    request
      ? prompt("workflow-writer", "rewriteNote", edits, {
          要求: request,
        })
      : "",
  );
}

export function workflowPlotAdjustment(
  title: string,
  text: string,
  feedback: string,
  edits?: PromptEdits,
  chapter?: { chapterNo: number; summary: string },
) {
  const outline = chapter
    ? `第${chapter.chapterNo}章《${title}》：${chapter.summary.trim()}`
    : "《" + title + "》";
  return sections(
    prompt("workflow-writer", "jsonSystem", edits, {
      JSON形状: prompt("workflow-writer", "plotShape", edits),
      补充要求: "",
    }),
    block("本章原章纲", outline),
    block("本章原正文（节选）", head(text, 2000)),
    block("用户要求", feedback.trim() || "换一个更有张力的剧情走向"),
    "【任务】" + prompt("workflow-writer", "plotRewriteTask", edits),
  );
}
export function readWorkflowAdjustment(raw: string) {
  const result = response(raw);
  const title = clean(result.title),
    summary = clean(result.summary);
  if (!title || !summary || /[\r\n\0]/.test(title) || summary.includes("\0"))
    throw Error("新章纲生成失败，请核对章名与章纲后重试");
  return { title, summary };
}
