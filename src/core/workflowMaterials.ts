// Mirrors the reference implementation 2.1.3, config/workflow-prompts.ts and
// utils/local-workflow-writer.ts. Prompts read only the supplied book.
import type { Library } from "./library.ts";
import type { WorkflowVolume } from "./workflowVolume.ts";
import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";
import { cardDetails, type Card } from "./cards.ts";
import { audiences } from "./bookProfile.ts";
import { ledgerIndex, ledgerView, type Hash } from "./storyLedger.ts";
import { currentLoreSettings } from "./writingLoreSettings.ts";
import { memoryOrder } from "./agentMemory.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
const writer = "workflow-writer";
function prompts(edits?: PromptEdits) {
  return (key: string, values: Record<string, string> = {}) =>
    resolvePrompt(edits, writer, key, values).text;
}
export const chapterTemperature = (edits?: PromptEdits) =>
  resolvePrompt(edits, writer, "contentSystem").temperature ?? 0.82;
export function chapterTargetWords(book: Book) {
  const match = book.prosePlan?.chapterTargetWords?.match(/([\d.]+)\s*(万)?/);
  if (!match) return 3000;
  const value = Math.round(Number(match[1]) * (match[2] ? 10000 : 1));
  return Number.isSafeInteger(value) && value > 0 ? value : 3000;
}
export function chapterBudget(targetWords: number) {
  const beatCount = Math.min(8, Math.max(3, Math.round(targetWords / 600)));
  return {
    beatCount,
    wordsPerBeat: Math.round(targetWords / beatCount),
    maxWords: Math.round(targetWords * 1.2),
  };
}
const head = (s: string, n: number) =>
  s.slice(0, n).replace(/[\uD800-\uDBFF]$/, "");
const lines = (values: (string | undefined)[]) =>
  values.filter(Boolean).join("\n");
function blocks(values: Record<string, string | undefined>) {
  return Object.entries(values)
    .flatMap(([label, value]) =>
      value?.trim() ? ["【" + label + "】\n" + value.trim()] : [],
    )
    .join("\n\n");
}
function config(book: Book) {
  const p = book.profile,
    plan = book.prosePlan;
  const entries = {
    平台: p?.platform,
    题材: p?.category,
    标签: p?.tags.join("、"),
    叙事人称: plan?.perspective || p?.perspective,
    目标读者: p?.audienceText || (p ? audiences[p.audience] : ""),
    核心卖点: plan?.sellingPoint,
    文风: plan?.writingStyle || book.storyStyle || p?.voice,
    叙事风格: plan?.narrativeStyle,
    补充设定: plan?.coreSetting,
    故事线约束: plan?.storyLine,
    全书目标字数: plan?.targetWords,
  };
  return Object.entries(entries)
    .flatMap(([label, value]) =>
      value?.trim() ? [label + "：" + value.trim()] : [],
    )
    .join("\n");
}
// A saved runtime override replaces the matching wizard block. Never send
// both versions of a constraint, including the duplicate in initial notes.
function activeSettings(book: Book) {
  const plan = book.prosePlan;
  if (!plan) return [book.notes];
  const material = currentLoreSettings(book)
    .split(/(?=^【[^】\n]+】[ \t]*\r?\n)/gm)
    .filter(
      (part) =>
        !(plan.coreSetting !== undefined && part.startsWith("【核心设定】")) &&
        !(plan.storyLine !== undefined && part.startsWith("【故事线】")),
    )
    .join("")
    .trim();
  return [
    material,
    book.notes.trim() !== plan.settings.trim() ? book.notes : "",
  ];
}
function outline(book: Book) {
  return lines([
    "书名：" + book.name,
    book.profile?.intro && "简介：" + book.profile.intro,
    book.prosePlan?.storyHook && "核心钩子：" + book.prosePlan.storyHook,
  ]);
}
function volumeText(v: WorkflowVolume) {
  const rows = ["卷《" + v.title + "》：" + v.summary];
  for (const stage of v.stages ?? []) {
    const details = [
      stage.goal && "目标 " + stage.goal,
      stage.startState && "起点 " + stage.startState,
      stage.endState && "终点 " + stage.endState,
      stage.mustHappen?.length
        ? "必须发生：" + stage.mustHappen.join("、")
        : "",
      stage.forbidden?.length ? "禁止发生：" + stage.forbidden.join("、") : "",
      stage.allowedNewElements?.length
        ? "允许引入：" + stage.allowedNewElements.join("、")
        : "",
    ];
    rows.push(
      "阶段「" +
        (stage.title ?? "") +
        "」：" +
        details.filter(Boolean).join("；"),
    );
  }
  return lines(rows);
}
const liveCard = (card: Card) =>
  !card.removed && card.referenceId === undefined;
export function characters(
  book: Book,
  context: string,
  cards?: readonly Card[],
) {
  const requested = cards ? new Set(cards) : undefined;
  const rows = book.cards.filter(
    (c) =>
      (requested ? !c.removed : liveCard(c)) &&
      c.kind === "角色" &&
      (!requested ||
        (requested.has(c) &&
          [c.title, ...(c.character?.aliases ?? [])].some(
            (name) => name.trim() && context.includes(name.trim()),
          ))),
  );
  if (!rows.length) return "";
  const index = new Map<string, Card[]>();
  for (const c of rows) {
    for (const name of new Set(
      [c.title, ...(c.character?.aliases ?? [])]
        .map((v) => v.trim())
        .filter(Boolean),
    )) {
      const group = index.get(name) ?? [];
      group.push(c);
      index.set(name, group);
    }
  }
  // Prioritize matching aliases and reserve identities before long biographies.
  const groups = [...index].sort(
    ([a], [b]) => Number(context.includes(b)) - Number(context.includes(a)),
  );
  const chosen = new Set<Card>();
  const names = [
    "作者保存的角色资料。重名和多义称呼须结合上下文判断，不能自行合并人物。",
  ];
  const ids = new Map(rows.map((row, i) => [row, i + 1]));
  const id = (c: Card) => c.title + "（角色 " + ids.get(c) + "）";
  for (const [name, group] of groups) {
    names.push(
      "称呼「" +
        name +
        "」" +
        (group.length > 1 ? "有歧义，候选：" : "对应 ") +
        group.map(id).join("、"),
    );
    group.forEach((c) => chosen.add(c));
  }
  for (const c of chosen) names.push(id(c) + "：" + head(cardDetails(c), 600));
  return head(lines(names), 7000);
}
function chapterLine(chapter: Chapter, no: number) {
  return (
    "第" +
    no +
    "章《" +
    chapter.title +
    "》：" +
    (chapter.prosePlan?.summary ?? "")
  );
}
function location(book: Book, c: Chapter, volume?: WorkflowVolume) {
  const index = book.chapters.indexOf(c);
  if (index < 0 || (volume && volume.title !== c.volume))
    throw Error("章节已删除或移至其他分卷");
  const spec = volume ??
    book.prosePlan?.volumes.find((v) => v.title === c.volume) ?? {
      title: c.volume,
      summary: "",
    };
  return { index, spec };
}
export function planPrompt(
  book: Book,
  volume: WorkflowVolume,
  start: number,
  count: number,
  final: boolean,
  edits?: PromptEdits,
) {
  const prompt = prompts(edits);
  const first = Math.max(0, start - 7);
  const recent = book.chapters
    .slice(first, start - 1)
    .map((c, i) => chapterLine(c, first + i + 1))
    .join("\n");
  const materials = blocks({
    主要人物: characters(book, recent),
    写作参数: config(book),
    作品大纲: outline(book),
    本卷规划: volumeText(volume),
    "已有章纲（最近几章）": recent,
  });
  const task = lines([
    "【任务】" +
      prompt("planTask", { 起始章号: String(start), 数量: String(count) }),
    prompt("planNote"),
    final ? prompt("planFinal") : "",
  ]);
  return [
    prompt("jsonSystem", {
      JSON形状: prompt("planShape"),
      补充要求: "",
    }).trim(),
    materials,
    task,
  ].join("\n\n");
}
export function beatsRequest(
  book: Book,
  c: Chapter,
  volume?: WorkflowVolume,
  edits?: PromptEdits,
) {
  const { index, spec } = location(book, c, volume);
  const plan = c.prosePlan;
  if (
    !plan ||
    plan.detail.trim() ||
    plan.planMeta?.beats.length ||
    plan.outlineSource === "user"
  )
    return null;
  const { beatCount, wordsPerBeat } = chapterBudget(chapterTargetWords(book));
  const prompt = prompts(edits);
  const note = prompt("beatsNote", {
    拍数: String(beatCount),
    每拍字数: String(wordsPerBeat),
  });
  const brief = chapterLine(c, index + 1);
  const materials = blocks({
    主要人物: characters(book, brief),
    写作参数: config(book),
    本卷规划: volumeText(spec),
    本章章纲: brief,
  });
  const input = [
    prompt("jsonSystem", { JSON形状: prompt("beatsShape"), 补充要求: note }),
    materials,
    "【任务】" + prompt("beatsTask"),
  ].join("\n\n");
  return { key: "chapter-beats:" + (index + 1), input };
}
export type ChapterPromptOptions = {
  volume?: WorkflowVolume;
  partialText?: string;
  instruction?: string;
  baseText?: string;
  promptEdits?: PromptEdits;
  hash?: Hash;
};
export function previousContext(
  book: Book,
  index: number,
  hash?: Hash,
  limit = 1600,
) {
  const before = book.chapters.slice(0, index);
  const visible = new Set(before.map((c) => c.memoryKey).filter(Boolean));
  const notes = (book.memories ?? [])
    .filter(
      (row) =>
        row.scope === "book" &&
        (!row.afterChapterKey || visible.has(row.afterChapterKey)),
    )
    .sort(memoryOrder);
  const corrections = [
    book.storyOpening?.text,
    ...before.map((c) => c.storyCorrection?.text),
  ];
  const memo = head(
    lines([...corrections, ...notes.map((row) => row.content)]),
    1500,
  );
  if (!hash || !index) return { memo, story: "" };
  const owner = { ...book, chapters: before };
  const verified = ledgerView(owner, ledgerIndex(owner, hash), index);
  const state = lines([
    ...verified.people.map(
      (p) =>
        p.name +
        "：" +
        p.state +
        " " +
        p.knowledge.map((k) => (k.knows ? "已知" : "未知") + k.fact).join("；"),
    ),
    ...verified.entries
      .slice(-3)
      .map((e) => chapterLineLabel(e.no, e.summary, e.facts)),
  ]);
  const hooks = verified.openThreads
    .slice(-6)
    .map((item) => "第" + item.no + "章：" + item.title);
  return {
    memo,
    story: lines([
      head(state, limit),
      hooks.length ? "未回收的伏笔：" : "",
      ...hooks,
    ]),
  };
}
const chapterLineLabel = (n: number, summary: string, facts: string) =>
  "第" + n + "章：" + lines([summary, facts]);
export function chapterPrompt(
  book: Book,
  c: Chapter,
  options: ChapterPromptOptions = {},
) {
  const { index, spec } = location(book, c, options.volume);
  const previous = book.chapters[index - 1],
    next = book.chapters[index + 1];
  const tail = previous?.body
    ? "《" +
      previous.title +
      "》结尾：\n" +
      previous.body.slice(-600).replace(/^[\uDC00-\uDFFF]/, "")
    : "";
  const { memo, story } = previousContext(book, index, options.hash);
  const plan = book.prosePlan;
  const detail =
    c.prosePlan?.detail ||
    c.prosePlan?.planMeta?.beats
      .map((line, i) => i + 1 + ". " + line)
      .join("\n");
  const chapter = chapterLine(c, index + 1);
  const rules = plan?.writingRules;
  const settings = book.cards
    .filter((s) => liveCard(s) && s.kind === "设定")
    .map((s) => s.title + "：" + cardDetails(s));
  const stories =
    book.stories?.storylines.map((s) =>
      lines([s.title || s.name, s.summary, s.goal, s.conflict]),
    ) ?? [];
  const base = lines([
    ...new Set([
      ...activeSettings(book),
      ...(plan?.worldItems ?? []),
      ...settings,
    ]),
  ]);
  const materials = blocks({
    写作参数: config(book),
    "写作规则（必须遵守，优先级最高）": rules,
    "作者备忘（规则与决定，必须遵守）": memo,
    作品大纲: outline(book),
    主要人物: characters(book, chapter + "\n" + tail),
    设定: base,
    故事线: plan?.storyLine === undefined ? lines(stories) : "",
    本卷规划: volumeText(spec),
    "故事状态（截至上一章，以此为准）": story,
    前情: tail,
    本章章纲: chapter,
    本章细纲: detail,
    "下一章章纲（衔接用，不要写进本章）":
      next?.volume === c.volume ? next.prosePlan?.summary : "",
    重写底稿: options.instruction?.trim() ? options.baseText : undefined,
  });
  const target = chapterTargetWords(book);
  const prompt = prompts(options.promptEdits);
  const system = prompt("contentSystem", {
    目标字数: String(target),
    上限字数: String(chapterBudget(target).maxWords),
  });
  const rewrite = options.instruction?.trim()
    ? prompt("rewriteNote", { 要求: options.instruction.trim() })
    : "";
  const partial = options.partialText?.trim();
  const task = partial
    ? ["【已写部分】", partial, "【任务】" + prompt("continueTask")].join("\n")
    : "【任务】" + prompt("freshTask", { 目标字数: String(target) });
  return [system, materials, rewrite, task].filter(Boolean).join("\n\n");
}
