import { readDetails } from "./studyResults.ts";
// Adapted from the reference implementation 2.1.3 agent-pi/research-tools.ts (AGPL-3.0).
import { paragraphs } from "./analysis.ts";
import type { book } from "./library.ts";
import { studyPlan } from "./report.ts";
import {
  attachmentId,
  headingStyles,
  type AttachmentView,
} from "./attachments.ts";

type Book = ReturnType<typeof book>;
type Hash = (text: string) => string;
type Args = Record<string, unknown>;
const positive = { type: "integer", minimum: 1 };
const offset = { type: "integer", minimum: 0 };
const id = { type: "string", pattern: "^[1-9][0-9]*$" };
const task = /^study-([1-9][0-9]*)-[0-9a-f]{64}$/;
const research = new RegExp("^research-" + attachmentId.source.slice(1));
export const breakdownFields = {
  attachmentId: { type: "string", pattern: attachmentId.source },
  projectId: id,
  chapterId: id,
  chapterNo: positive,
  taskId: { type: "string", pattern: task.source + "|" + research.source },
  includeSource: { type: "boolean" },
  paragraphFrom: positive,
  characterOffset: offset,
  catalogOffset: offset,
};
export const reparseFields = {
  attachmentId: breakdownFields.attachmentId,
  headingStyle: { type: "string", enum: headingStyles },
};

export function validateReparse(args: Args) {
  if (
    !args ||
    typeof args !== "object" ||
    Object.keys(args).some((key) => !Object.hasOwn(reparseFields, key)) ||
    typeof args.attachmentId !== "string" ||
    !attachmentId.test(args.attachmentId) ||
    !headingStyles.some((style) => style === args.headingStyle)
  )
    throw Error("请选择本会话附件和有效的分章方式");
  return {
    attachmentId: args.attachmentId,
    headingStyle: args.headingStyle as (typeof headingStyles)[number],
  };
}

function invalid(): never {
  throw Error("拆书查询范围或位置无效");
}
function integer(n: unknown, min: number): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= min;
}
function numberId(value: unknown) {
  if (value === undefined) return;
  if (
    typeof value !== "string" ||
    !integer(Number(value), 1) ||
    String(Number(value)) !== value
  )
    invalid();
  return Number(value);
}

export function validateBreakdown(args: Args) {
  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    Object.keys(args).some((k) => !Object.hasOwn(breakdownFields, k))
  )
    invalid();
  const attachment = args.attachmentId;
  if (
    attachment !== undefined &&
    (typeof attachment !== "string" ||
      !attachmentId.test(attachment) ||
      args.projectId !== undefined ||
      args.taskId !== undefined)
  )
    invalid();
  const {
    chapterNo,
    taskId,
    includeSource = false,
    paragraphFrom = 1,
    characterOffset = 0,
    catalogOffset = 0,
  } = args;
  const chapterId = numberId(args.chapterId);
  let projectId = numberId(args.projectId);
  const scopedTask = typeof taskId === "string" && research.test(taskId);
  if (scopedTask && projectId !== undefined) invalid();
  if (taskId !== undefined && !scopedTask) {
    if (typeof taskId !== "string") invalid();
    const match = task.exec(taskId);
    if (!match) invalid();
    const linked = numberId(match[1]);
    if (projectId !== undefined && projectId !== linked) invalid();
    projectId = linked;
  }
  if (
    chapterNo !== undefined &&
    (chapterId !== undefined || !integer(chapterNo, 1))
  )
    invalid();
  const chapter = chapterId ?? chapterNo;
  if (
    typeof includeSource !== "boolean" ||
    !integer(paragraphFrom, 1) ||
    !integer(characterOffset, 0) ||
    !integer(catalogOffset, 0) ||
    (chapter !== undefined && !projectId && !attachment && !scopedTask) ||
    (includeSource && !chapter) ||
    (!includeSource &&
      (args.paragraphFrom !== undefined ||
        args.characterOffset !== undefined)) ||
    (args.catalogOffset !== undefined &&
      ((!projectId && !attachment) || chapter || taskId))
  )
    invalid();
  return {
    attachment,
    projectId,
    chapter,
    taskId,
    includeSource,
    paragraphFrom,
    characterOffset,
    catalogOffset,
  };
}

// Attachment IDs never enter the public project index. Resolve ownership in
// the host before handing this function a session-local book and its view.
export function readAttachment(
  book: Book,
  view: AttachmentView,
  args: Args,
): string {
  const q = validateBreakdown(args);
  if (!q.attachment || q.attachment !== view.id) invalid();
  if (q.chapter) {
    const chapter = book.chapters[q.chapter - 1];
    if (!chapter) throw Error("章节不属于所选附件");
    return JSON.stringify({
      attachment: view,
      projectTitle: book.name,
      id: q.chapter,
      sortNo: q.chapter,
      title: chapter.title,
      wordCount: chapter.body.replace(/\s/g, "").length,
      status: "wait",
      analysis: null,
      ...(q.includeSource
        ? sourcePage(chapter.body, q.paragraphFrom, q.characterOffset)
        : {}),
    });
  }
  const offset = q.catalogOffset,
    end = offset + 100;
  return JSON.stringify({
    attachment: view,
    title: book.name,
    chapters: book.chapters.slice(offset, end).map((chapter, i) => ({
      id: offset + i + 1,
      sortNo: offset + i + 1,
      title: chapter.title,
      wordCount: chapter.body.replace(/\s/g, "").length,
      status: "wait",
    })),
    totalChapters: book.chapters.length,
    nextCatalogOffset: end < book.chapters.length ? end : null,
    report: null,
    progress: 0,
    notes: view.notes,
    tasks: [],
  });
}

export function sourcePage(body: string, from: number, offset: number) {
  const lines = paragraphs(body);
  if (from > lines.length) throw Error("原文位置无效");
  const rows = [];
  let remaining = 10000;
  for (let i = from - 1; i < lines.length; i++) {
    const chars = Array.from(lines[i]),
      start = i === from - 1 ? offset : 0;
    if (start >= chars.length) throw Error("原文字符位置超出该段");
    const end = Math.min(chars.length, start + remaining);
    rows.push({
      paragraph: i + 1,
      offset: start,
      text: chars.slice(start, end).join(""),
    });
    remaining -= end - start;
    if (end < chars.length)
      return {
        paragraphs: rows,
        next: { paragraphFrom: i + 1, characterOffset: end },
      };
    if (!remaining || rows.length === 30)
      return {
        paragraphs: rows,
        next:
          i + 1 < lines.length
            ? { paragraphFrom: i + 2, characterOffset: 0 }
            : null,
      };
  }
  return { paragraphs: rows, next: null };
}

// Accept old prose results only when studyPlan has matched the source fingerprint.
// Structured results must pass the parser and only its selected fields are exposed.
function prose(output?: string) {
  return output && !/^\s*(?:[\[{]|```)/.test(output)
    ? output.trim() || null
    : null;
}
function indexProject(project: Book, hash?: Hash) {
  const plan =
    hash &&
    (project.chapters.some((c) => c.agentPace) ||
      project.runs.some((r) => r.task === "拆解" && r.study))
      ? studyPlan(project, hash)
      : undefined;
  const analyses = new Map(
    plan?.items.map((row) => [row.number, row.analysis ?? prose(row.output)]),
  );
  const indexed = new Map(
    plan?.items.flatMap(({ number, key }) => {
      const card = project.chapters[number - 1].agentPace;
      return card?.key === key ? [[number, card] as const] : [];
    }),
  );
  const chapters = project.chapters.map((c, i) => ({
    id: i + 1,
    sortNo: i + 1,
    title: c.title,
    wordCount: c.body.replace(/\s/g, "").length,
    ...(indexed.has(i + 1) ? { indexed: true } : {}),
    status: analyses.get(i + 1) ? "done" : "wait",
  }));
  const done = chapters.filter((c) => c.status === "done").length;
  const progress = chapters.length
    ? Math.round((100 * done) / chapters.length)
    : 0;
  const summary = {
    id: project.localBookId,
    title: project.name,
    wordCount: chapters.reduce((sum, c) => sum + c.wordCount, 0),
    chapterCount: chapters.length,
    progress,
    status: done && done === chapters.length ? "done" : "wait",
  };
  return { plan, indexed, analyses, chapters, summary };
}

function reports(project: Book, plan?: ReturnType<typeof studyPlan>) {
  // Local reports are immutable results, not running jobs. Their source keys
  // bind a lookup to the project, chapter order and exact set of analyses.
  function entry(
    label: string,
    key: string,
    numbers: number[],
    report: unknown,
  ) {
    const view = {
      taskId: "study-" + project.localBookId + "-" + key,
      projectId: project.localBookId,
      title: project.name,
      scope: label + " · 第" + numbers.join("、") + "章",
      status: "completed",
      statusText: "已完成",
      phase: "report",
      done: numbers.length,
      total: numbers.length,
    };
    return { view, report, numbers };
  }
  const report = plan?.review ?? prose(plan?.full);
  const tasks =
    plan
      ?.sections()
      .flatMap((part) =>
        part.review
          ? [entry(part.label, part.key, part.numbers, part.review)]
          : [],
      ) ?? [];
  if (plan && report)
    tasks.unshift(
      entry(
        "全书报告",
        plan.structuredKey,
        plan.items.map((r) => r.number),
        report,
      ),
    );
  return { report, tasks };
}

export function readBreakdown(
  books: Book[],
  owner: Book,
  args: Args,
  hash?: Hash,
): string {
  const q = validateBreakdown(args);
  if (q.attachment) throw Error("请从当前会话读取已登记的附件");
  if (q.taskId && research.test(q.taskId))
    throw Error("请通过当前会话查看任务");
  if (!books.includes(owner)) throw Error("当前作品已移除");
  // Only the two confirmed reference/project imports set studySource.
  // A regular manuscript can have chapter cards and study notes too.
  const counts = new Map<number, number>();
  for (const { localBookId: id } of books)
    counts.set(id, (counts.get(id) ?? 0) + 1);
  const projects = books.filter(
    (b) =>
      b.studySource === true &&
      integer(b.localBookId, 1) &&
      counts.get(b.localBookId) === 1,
  );
  if (!q.projectId)
    return JSON.stringify(
      projects
        .sort(
          (a, b) =>
            (b.profile?.updated ?? 0) - (a.profile?.updated ?? 0) ||
            b.localBookId - a.localBookId,
        )
        .map((b) => indexProject(b, hash).summary),
    );
  const project = projects.find((b) => b.localBookId === q.projectId);
  if (!project) throw Error("参考书尚未导入，请先导入拆书项目");
  const { plan, indexed, analyses, chapters, summary } = indexProject(
    project,
    hash,
  );
  const { report, tasks } =
    q.taskId || !q.chapter
      ? reports(project, plan)
      : { report: null, tasks: [] };
  const found = tasks.find((t) => t.view.taskId === q.taskId);
  if (q.taskId && !found) throw Error("拆书任务不存在或结果已过期");
  const selected = found ? { ...found.view, report: found.report } : undefined;
  if (q.chapter) {
    const c = chapters[q.chapter - 1];
    if (!c) throw Error("章节不属于所选参考书");
    if (found && !found.numbers.includes(c.sortNo))
      throw Error("该章节不在任务范围内");
    const source = project.chapters[q.chapter - 1];
    const card = !found && indexed.get(q.chapter);
    const analysis = analyses.get(q.chapter) ?? null;
    return JSON.stringify({
      ...(selected
        ? {
            task: selected,
            chapter: {
              id: c.id,
              title: c.title,
              sortNo: c.sortNo,
              done: c.status === "done",
            },
            sourceChanged: false,
          }
        : { projectId: summary.id, projectTitle: summary.title, ...c }),
      analysis,
      ...(card
        ? { indexCard: { oneLine: card.oneLine, ...readDetails(card) } }
        : {}),
      ...(q.includeSource
        ? sourcePage(source.body, q.paragraphFrom, q.characterOffset)
        : {}),
    });
  }
  if (selected) return JSON.stringify(selected);
  const from = q.catalogOffset,
    end = from + 100;
  return JSON.stringify({
    id: summary.id,
    title: summary.title,
    chapters: chapters.slice(from, end),
    totalChapters: chapters.length,
    nextCatalogOffset: end < chapters.length ? end : null,
    ...(plan?.workbenchReview && !plan.review
      ? { workbenchReport: plan.workbenchReview, covered: plan.covered }
      : {}),
    report,
    progress: summary.progress,
    notes: [],
    tasks: tasks.map((t) => t.view),
  });
}
