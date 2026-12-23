import type { PromptEdits } from "./prompts/catalog.ts";
import { studyText } from "./prompts/study.ts";
import {
  paragraphs,
  parseChapter,
  parseReport,
  readJSON,
  type Analysis,
  type Review,
} from "./analysis.ts";
import type { book } from "./library.ts";
import { chapterJob, readStudyAnswer, type StudyJob } from "./breakdown.ts";
import { studyPlan } from "./report.ts";
import { reportPackets } from "./studySections.ts";
import {
  researchNumbers,
  type ResearchTask,
  type ResearchSource,
  type ResearchChapter,
} from "./researchTask.ts";

type Book = ReturnType<typeof book>;
type Hash = (s: string) => string;
type Args = Record<string, unknown>;
const key = (title: string, body: string, hash: Hash) =>
  hash(JSON.stringify({ 章题: title, 正文: body }));
const catalog = (source: Book, hash: Hash) =>
  hash(JSON.stringify([source.name, source.chapters.map((c) => c.title)]));
export const changed = "参考书原文或目录已变化，请重新确认任务范围";

export function matchSource(t: ResearchTask, source: Book, hash: Hash) {
  if (catalog(source, hash) !== t.catalog) throw Error(changed);
  return t.chapters.map((c) => {
    const src = source.chapters[c.number - 1];
    if (
      !src ||
      src.title !== c.title ||
      key(src.title, src.body, hash) !== c.key
    )
      throw Error(changed);
    return { number: c.number, title: c.title, body: src.body };
  });
}

export function researchPlan(
  source: Book,
  target: ResearchSource,
  thread: string,
  model: string,
  distill: boolean,
  args: Args,
  history: ResearchTask[],
  hash: Hash,
) {
  const selected = researchNumbers(args, source.chapters.length);
  const previous = new Map<number, string>();
  if (!distill && "projectId" in target) {
    for (const item of studyPlan(source, hash).items)
      if (item.analysis)
        previous.set(item.number, JSON.stringify(item.analysis));
  }
  const chapters = selected.map((number) => {
    const c = source.chapters[number - 1],
      lines = paragraphs(c.body).length;
    if (!lines) throw Error("第 " + number + " 章没有正文，请调整范围");
    const stamp = key(c.title, c.body, hash);
    let output = previous.get(number);
    if (!distill && "attachmentId" in target) {
      for (const prior of history) {
        const other = prior.target;
        if (
          prior.kind !== "breakdown" ||
          prior.thread !== thread ||
          !("attachmentId" in other) ||
          other.attachmentId !== target.attachmentId ||
          other.revision !== target.revision
        )
          continue;
        output = prior.chapters.find(
          (x) => x.number === number && x.key === stamp,
        )?.output;
        if (output) break;
      }
    }
    return {
      number,
      title: c.title,
      key: stamp,
      lines,
      words: c.body.replace(/\s/g, "").length,
      ...(output ? { output, reused: true } : {}),
    };
  });
  const first = selected[0],
    last = selected.at(-1)!;
  const scope =
    selected.length === source.chapters.length
      ? "全书"
      : first === last
        ? "第 " + first + " 章"
        : last - first + 1 === selected.length
          ? "第 " + first + "—" + last + " 章"
          : selected.length <= 12
            ? "第 " + selected.join("、") + " 章"
            : "所选 " + selected.length + " 章";
  const supplied =
    typeof args.skillName === "string" ? args.skillName.replace(/\s/g, "") : "";
  const defaultName =
    "《" +
    (source.name.replace(/[\s/\\\0-\x1f]/g, "") || "参考书") +
    "》写作方法" +
    (scope === "全书" ? "" : "（" + scope.replace(/\s/g, "") + "）");
  const skillName =
    supplied || defaultName.slice(0, 60).replace(/[\uD800-\uDBFF]$/, "");
  const calibration = selected.length < 10 ? 0 : Number(args.calibration ?? 2);
  const task: ResearchTask = {
    id: "research-" + crypto.randomUUID(),
    kind: distill ? "distillation" : "breakdown",
    thread,
    target,
    title: source.name.trim() || "参考书",
    model,
    catalog: catalog(source, hash),
    scope,
    chapters,
    status: "running",
    created: Date.now(),
    ...(distill ? { calibration, skillName } : {}),
  };
  return task;
}

export function taskSummary(t: ResearchTask, withReport = false) {
  const breakdown = t.kind === "breakdown";
  const step = t.cache?.at(-1)?.step;
  const readCount = new Set(
    t.cache?.flatMap((r) =>
      r.step?.startsWith("read:") ? [r.step.split(":")[1]] : [],
    ),
  ).size;
  const done = breakdown
    ? t.chapters.filter((c) => c.output).length
    : t.status === "completed"
      ? t.chapters.length
      : Math.max(0, readCount - Number(step?.startsWith("read:") ?? false));
  const statusText = {
    running: "正在运行",
    pausing: "正在保存当前片段，完成后暂停",
    paused: "已暂停",
    cancelled: "已取消，已完成结果保留",
    completed: "已完成",
    failed: "未完成，可继续",
  }[t.status];
  return {
    taskId: t.id,
    kind: t.kind,
    ...("projectId" in t.target
      ? { projectId: t.target.projectId }
      : { attachmentId: t.target.attachmentId, revision: t.target.revision }),
    model: t.model,
    ...(withReport ? { chapterNos: t.chapters.map((c) => c.number) } : {}),
    title: t.title,
    scope: t.scope,
    status: t.status,
    statusText,
    phase: breakdown
      ? done === t.chapters.length
        ? "report"
        : "chapters"
      : t.status === "completed"
        ? "compile"
        : (step?.split(":")[0] ?? "read"),
    savedStep: step,
    done,
    total: t.chapters.length,
    skillName: t.skillName,
    calibration: t.calibration,
    savedSteps: t.cache?.length,
    error: t.error,
    ...(withReport && t.report
      ? {
          report: parseReport(
            readJSON(t.report),
            t.chapters.map((c) => c.number),
          ),
        }
      : {}),
  };
}

// Keep a mapping to the source paragraph number even when a single paragraph
// spans several model calls. Rebuild node IDs when combining chapter cards.
function windows(body: string) {
  const groups: { start: number; lines: string[] }[] = [];
  let size = 12000;
  for (const [i, line] of paragraphs(body).entries()) {
    let start = 0;
    while (start < line.length) {
      let end = Math.min(start + 12000, line.length);
      if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1])) end--;
      const part = line.slice(start, end);
      if (size + part.length + 1 > 12000) {
        groups.push({ start: i, lines: [] });
        size = 0;
      }
      groups.at(-1)!.lines.push(part);
      size += part.length + 1;
      start = end;
    }
  }
  return groups;
}
type Complete = (
  id: string,
  text: string,
  validate: (output: string) => void,
  temperature?: number,
) => Promise<string>;
export async function analyzeChapter(
  source: Book,
  chapter: ResearchChapter,
  hash: Hash,
  complete: Complete,
  edits?: PromptEdits,
) {
  const c = source.chapters[chapter.number - 1];
  const parts = windows(c.body),
    cards: Analysis[] = [];
  let id = 0;
  for (const [i, part] of parts.entries()) {
    const fragment = { ...c, body: part.lines.join("\n") };
    const chapters = source.chapters.slice();
    chapters[chapter.number - 1] = fragment;
    const view = { ...source, chapters };
    const job = chapterJob(view, fragment, hash, edits);
    const parse = (raw: string) =>
      parseChapter(
        readJSON(readStudyAnswer(view, job, raw)),
        part.lines.length,
      );
    const result = parse(
      await complete(
        "chapter:" + chapter.number + ":" + i,
        job.text,
        parse,
        job.temperature,
      ),
    );
    result.outline = result.outline.map((n) => ({
      ...n,
      id: ++id,
      startPara: n.startPara! + part.start,
      endPara: n.endPara! + part.start,
    }));
    cards.push(result);
  }
  const output = JSON.stringify(
    parseChapter(
      {
        summary: cards.map((c) => c.summary).join("\n"),
        score: Math.round(
          cards.reduce((s, c) => s + c.score!, 0) / cards.length,
        ),
        golden: cards[0].golden,
        outline: cards.flatMap((c) => c.outline),
        rhythm: cards.flatMap((c) => c.rhythm),
        setting: cards.flatMap((c) => c.setting),
        relations: cards.flatMap((c) => c.relations),
      },
      chapter.lines,
    ),
  );
  if (output.length > 1000000)
    throw Error("章节卡内容过长，请缩小原文章节范围");
  return output;
}

export async function analyzeReport(
  t: ResearchTask,
  source: Book,
  hash: Hash,
  complete: Complete,
  edits?: PromptEdits,
) {
  const items = t.chapters.map((c) => ({
    number: c.number,
    title: c.title,
    analysis: parseChapter(readJSON(c.output!), c.lines),
  }));
  // Only the selected, verified cards, with their original chapter numbers.
  const sections = reportPackets(items, t.catalog, hash, []),
    results: Review[] = [];
  for (const [i, part] of sections.entries()) {
    if (part.oversize) throw Error("单章细纲过长，请精简后重新确认");
    const job: StudyJob = {
      task: "全书报告",
      key: part.key,
      ...studyText("report", edits, part.material, part.text),
      number: 0,
      numbers: part.numbers,
    };
    const parse = (raw: string) =>
      parseReport(readJSON(readStudyAnswer(source, job, raw)), part.numbers);
    results.push(
      parse(await complete("report:" + i, job.text, parse, job.temperature)),
    );
  }
  const output = JSON.stringify(
    parseReport(
      {
        editorNotes: results.map((r) => r.editorNotes).join("\n\n"),
        outlineRecovery: results.flatMap((r) => r.outlineRecovery),
        characterArcs: results.flatMap((r) => r.characterArcs),
        foreshadowLedger: results.flatMap((r) => r.foreshadowLedger),
        pacingCurve: results.flatMap((r) => r.pacingCurve),
        reusableTechniques: results.flatMap((r) => r.reusableTechniques),
      },
      items.map((c) => c.number),
    ),
  );
  if (output.length > 1000000) throw Error("范围报告过长，请选择较小范围");
  return output;
}

// Match the reference implementation pi_breakdown_tasks.rs and pi_distillation.rs. These
// are planning estimates only and never stand in for actual model usage.
export function estimateResearch(t: ResearchTask, fresh: boolean) {
  const reserve = t.calibration ?? 0;
  const source = t.chapters
    .slice(0, t.chapters.length - reserve)
    .filter((c) => fresh || !c.reused);
  const words = source.reduce((n, c) => n + c.words, 0);
  const calls = source.reduce((n, c) => n + Math.ceil(c.words / 12000), 0);
  if (t.kind === "breakdown")
    return {
      tokens: words + calls * 4000 + t.chapters.length * 1500,
      min: Math.ceil(calls / 3) + 1,
      max: Math.ceil(calls * 1.5) + 3,
    };
  const groups = Math.ceil(source.length / 40);
  const samples = Math.max(
    1,
    Math.ceil(Math.min(words, source.length * 4800) / 15000),
  );
  const requests =
    calls + groups + Number(groups > 1) + samples + 2 + Number(reserve > 0);
  const held = t.chapters
    .slice(source.length)
    .reduce((n, c) => n + Math.min(c.words, 8000), 0);
  return {
    tokens: (words + held) * 2 + requests * 2000,
    min: Math.max(1, Math.ceil(requests / 4)),
    max: Math.max(2, requests),
  };
}
