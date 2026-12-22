// Workflow writer. Pure planning functions share a single directory order.
// Only appendChapterBatch mutates an author-approved book, in one splice.
import { chapter, volumeOrder, type Library } from "./library.ts";
import { blank, type ProsePlan } from "./queue.ts";
import { storySettings, type Plan } from "./plans.ts";
import { readOutline } from "./planOutline.ts";
import {
  normalizeWorkflowVolume,
  volumeTargetCount,
  type WorkflowVolume,
} from "./workflowVolume.ts";
import { planPrompt } from "./workflowMaterials.ts";
import type { PromptEdits } from "./prompts/catalog.ts";

export type { WorkflowVolume } from "./workflowVolume.ts";
export {
  chapterTargetWords,
  chapterBudget,
  chapterTemperature,
  chapterPrompt,
  beatsRequest,
} from "./workflowMaterials.ts";
export type { ChapterPromptOptions } from "./workflowMaterials.ts";
type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
type Pending = (c: Chapter, index: number) => boolean;
export const PLAN_BATCH_SIZE = 10;
export function workflowVolumes(plan: Plan): WorkflowVolume[] {
  return readOutline(plan.outline).volumes.map(normalizeWorkflowVolume);
}
export function workflowProsePlan(plan: Plan): ProsePlan {
  const outline = readOutline(plan.outline);
  const hook =
    typeof outline.storyHook === "string" ? outline.storyHook.trim() : "";
  const world = Array.isArray(outline.worldItems)
    ? outline.worldItems
        .filter((v) => typeof v === "string" && !!v.trim())
        .map((s) => s.trim())
    : [];
  return {
    targetWords: plan.targetWords?.trim() ?? "",
    chapterTargetWords: plan.chapterTargetWords?.trim() ?? "",
    perspective: plan.storyPerspective?.trim() ?? "",
    settings: storySettings(plan).trim(),
    volumes: outline.volumes.map(normalizeWorkflowVolume),
    ...(plan.sellingPoint?.trim()
      ? { sellingPoint: plan.sellingPoint.trim() }
      : {}),
    ...(hook ? { storyHook: hook } : {}),
    ...(world.length ? { worldItems: world } : {}),
  };
}

export type VolumeWork = {
  volume: WorkflowVolume;
  orderedChapters: Chapter[];
  pendingInVolume: Chapter[];
  writtenInVolume: number;
  targetCount: number;
  remaining: number;
  remainingAfter: number;
  start: number;
  count: number;
};
const pendingDefault: Pending = (c) =>
  !!c.prosePlan &&
  c.workflowIncomplete !== false &&
  (c.workflowIncomplete === true || (blank(c) && !c.step));
function directory(book: Book, volumes: WorkflowVolume[]) {
  const order = volumeOrder(book);
  // Old books can have no explicit volume table. An explicitly deleted
  // volume in a modern book must never be recreated from a stale plan.
  const names =
    book.volumeNames?.length ||
    book.sectionTrash?.some((row) => row.kind === "volume")
      ? order
      : [...new Set([...volumes.map((v) => v.title), ...order])];
  const ranks = new Map(names.map((name, i) => [name, i]));
  let prior = -1;
  for (const chapter of book.chapters) {
    const rank = ranks.get(chapter.volume);
    if (rank === undefined || rank < prior)
      throw Error("目录顺序已变化，请先整理分卷");
    prior = rank;
  }
  return names;
}
export function resolveVolumeWork(
  book: Book,
  volumes: WorkflowVolume[] = book.prosePlan?.volumes ?? [],
  pending: Pending = pendingDefault,
): VolumeWork | null {
  if (!book.prosePlan && !volumes.length) return null;
  const names = directory(book, volumes);
  const indexed = new Map(volumes.map((v) => [v.title, v]));
  if (indexed.size !== volumes.length)
    throw Error("工作流分卷重名，请先核对目录");
  let cursor = 0;
  let result: VolumeWork | null = null;
  for (const title of names) {
    const volume = indexed.get(title) ?? { title, summary: "" };
    const first = cursor,
      pendingInVolume: Chapter[] = [];
    while (
      cursor < book.chapters.length &&
      book.chapters[cursor].volume === title
    ) {
      const c = book.chapters[cursor];
      if (pending(c, cursor)) pendingInVolume.push(c);
      cursor++;
    }
    const materialized = cursor - first;
    const writtenInVolume = materialized - pendingInVolume.length;
    const targetCount = volumeTargetCount(volume, materialized);
    const remaining = targetCount - writtenInVolume;
    if (!remaining) continue;
    if (result) {
      if (!Number.isSafeInteger(result.remaining + remaining))
        throw Error("请核对工作流章节数量");
      result.remainingAfter += remaining;
      result.remaining += remaining;
    } else {
      result = {
        volume,
        pendingInVolume,
        writtenInVolume,
        targetCount,
        orderedChapters: book.chapters.slice(),
        remaining,
        remainingAfter: 0,
        start: cursor + 1,
        count: pendingInVolume.length
          ? 0
          : Math.min(PLAN_BATCH_SIZE, targetCount - materialized),
      };
    }
  }
  return result;
}
export function countRemainingChapters(
  book: Book,
  volumes?: WorkflowVolume[],
  pending?: Pending,
) {
  return resolveVolumeWork(book, volumes, pending)?.remaining ?? 0;
}

export type PlanningRequest = {
  key: string;
  input: string;
  volume: string;
  count: number;
  start: number;
};
export function planningRequest(
  book: Book,
  work: VolumeWork,
  promptEdits?: PromptEdits,
): PlanningRequest {
  const { volume, start, count } = work;
  if (work.pendingInVolume.length || count < 1)
    throw Error("请先完成本卷已规划的章节");
  const rank = directory(book, book.prosePlan?.volumes ?? [volume]).indexOf(
    volume.title,
  );
  if (
    rank < 0 ||
    work.orderedChapters.length !== book.chapters.length ||
    work.orderedChapters.some((c, i) => book.chapters[i] !== c)
  )
    throw Error("工作流目录已变更，请重新规划");
  return {
    key: "chapter-plan:" + (rank + 1) + ":" + start,
    volume: volume.title,
    count,
    start,
    input: planPrompt(
      book,
      volume,
      start,
      count,
      work.writtenInVolume + count >= work.targetCount,
      promptEdits,
    ),
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
function readResponse(raw: string, key: "chapters" | "beats") {
  const value = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/i, "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let data: unknown;
  try {
    data = JSON.parse(value);
  } catch {
    throw Error("生成结果不是完整的 JSON，请核对后重试");
  }
  if (!object(data) || !Array.isArray(data[key]) || !data[key].length)
    throw Error("生成结果缺少 " + key + "，请重新生成");
  return { items: data[key] as unknown[], hook: data.endHook };
}
export type PlannedChapter = { title: string; summary: string };
function validateCount(count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > PLAN_BATCH_SIZE)
    throw Error("每次规划 1 到 10 章");
}
function checked(item: PlannedChapter) {
  if (
    !item ||
    typeof item.title !== "string" ||
    !item.title.trim() ||
    /[\r\n\0]/.test(item.title) ||
    typeof item.summary !== "string" ||
    item.summary.includes("\0")
  )
    throw Error("章纲的章名或概要无效");
  return { title: item.title.trim(), summary: item.summary.trim() };
}
export function parseChapterBatch(
  raw: string,
  count: number,
): PlannedChapter[] {
  validateCount(count);
  const { items } = readResponse(raw, "chapters");
  const plans = items
    .flatMap((item) =>
      object(item) && text(item.title)
        ? [{ title: text(item.title), summary: text(item.summary) }]
        : [],
    )
    .slice(0, count);
  if (!plans.length) throw Error("章纲规划结果为空，请重试");
  return plans.map(checked);
}

export function appendChapterBatch(
  book: Book,
  request: PlanningRequest,
  items: PlannedChapter[],
  now?: number,
): Chapter[] {
  const { volume, start, count } = request;
  validateCount(count);
  if (!Array.isArray(items) || !items.length || items.length > count)
    throw Error("章纲数量超出本次规划范围");
  const plans = items.map(checked);
  const volumes = book.prosePlan?.volumes ?? [];
  const names = directory(book, volumes);
  const rank = names.indexOf(volume);
  if (rank < 0 || request.key !== "chapter-plan:" + (rank + 1) + ":" + start)
    throw Error("分卷已删除或移动，请重新规划");
  let offset = 0,
    existing = 0;
  const before = new Set(names.slice(0, rank));
  for (const c of book.chapters) {
    if (c.volume === volume) existing++;
    else if (before.has(c.volume)) offset++;
  }
  const end = offset + existing;
  if (start !== end + 1) {
    if (
      start >= offset + 1 &&
      plans.every((row, i) => {
        const c = book.chapters[start + i - 1];
        return (
          c?.volume === volume &&
          c.title === row.title &&
          c.prosePlan?.summary === row.summary &&
          c.prosePlan.outlineSource === "volume_ai"
        );
      })
    )
      return [];
    throw Error("目录已变化，请重新核对本批章纲");
  }
  const spec = volumes.find((v) => v.title === volume);
  if (spec && volumeTargetCount(spec, existing) < existing + plans.length)
    throw Error("卷目标章数已变化，请重新规划");
  const selected = book.chapters[book.index];
  const created = plans.map((p, i) => ({
    ...chapter(start + i),
    volume,
    title: p.title,
    ...(now === undefined ? {} : { created: now }),
    prosePlan: {
      summary: p.summary,
      detail: "",
      expanded: false,
      outlineSource: "volume_ai" as const,
    },
  }));
  book.chapters.splice(end, 0, ...created);
  book.index = selected ? book.chapters.indexOf(selected) : 0;
  return created;
}
export function parseChapterBeats(raw: string) {
  const { items, hook } = readResponse(raw, "beats");
  const beats = items
    .map((item) => {
      if (!object(item)) return text(item);
      const scene = text(item.scene),
        purpose = text(item.purpose),
        conflict = text(item.conflict);
      if (!scene) return "";
      return (
        (purpose ? "［" + purpose + "］" : "") +
        scene +
        (conflict ? "｜冲突：" + conflict : "")
      );
    })
    .filter(Boolean)
    .slice(0, 10);
  if (!beats.length || beats.some((line) => line.includes("\0")))
    throw Error("细纲缺少有效情节，请重新生成");
  const end = text(object(hook) ? hook.text : hook);
  if (end.includes("\0")) throw Error("细纲章末钩子无效");
  return [
    ...beats.map((line, i) => i + 1 + ". " + line),
    ...(end ? ["章末钩子：" + end] : []),
  ].join("\n");
}
