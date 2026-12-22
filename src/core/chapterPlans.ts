import { chapter, volumeOrder, type Library } from "./library.ts";
import { validPlanMeta, type ChapterPlan } from "./queue.ts";
import type { Card } from "./cards.ts";

type Owner = Library["books"][number];
type Args = Record<string, unknown>;
const short = { type: "string", minLength: 1, maxLength: 160 };
const planFields = {
  title: { ...short, maxLength: 80 },
  summary: { ...short, maxLength: 400 },
  beats: { type: "array", maxItems: 8, items: short },
  characters: { type: "array", maxItems: 12, items: short },
};
export const chapterPlanFields = {
  volumeId: { type: "string", pattern: "^[1-9][0-9]*$" },
  chapters: {
    type: "array",
    minItems: 1,
    maxItems: 20,
    items: {
      type: "object",
      properties: planFields,
      required: ["title", "summary"],
      additionalProperties: false,
    },
  },
};
export function chapterPlans(args: Args) {
  const rows = args.chapters;
  if (
    typeof args.volumeId !== "string" ||
    !/^[1-9]\d*$/.test(args.volumeId) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 20
  )
    throw Error("请选择分卷，每次写 1 到 20 章章纲");
  return rows.map((item, i) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).some((k) => !Object.hasOwn(planFields, k))
    )
      throw Error("章纲字段无效");
    const { title, summary, beats = [], characters = [] } = item as Args;
    const meta = { source: "agent", beats, characters };
    if (
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 80 ||
      /[\r\n\0]/.test(title) ||
      typeof summary !== "string" ||
      !summary.trim() ||
      summary.length > 400 ||
      summary.includes("\0") ||
      !validPlanMeta(meta)
    )
      throw Error("第 " + (i + 1) + " 章标题、章纲或出场人物无效");
    const planMeta = {
      source: "agent" as const,
      beats: meta.beats.map((s) => s.trim()),
      characters: meta.characters.map((s) => s.trim()),
    };
    return { title: title.trim(), summary: summary.trim(), planMeta };
  });
}

// Plan the entire insertion on the current directory before touching any row.
// Only the suffix of empty, unplanned chapters in the requested volume is reusable.
export function previewPlans(owner: Owner, cards: Card[], args: Args) {
  const input = chapterPlans(args);
  const known = new Set(
    cards
      .filter((c) => c.kind === "角色" && !c.removed && owner.cards.includes(c))
      .flatMap((c) => [c.title, ...(c.character?.aliases ?? [])]),
  );
  const volumes = volumeOrder(owner),
    rank = Number(args.volumeId) - 1,
    volume = volumes[rank];
  if (!volume) throw Error("请重新选择本书分卷");
  const ranks = new Map(volumes.map((v, i) => [v, i]));
  const chapters = owner.chapters;
  let end = 0,
    previous = -1;
  for (const c of chapters) {
    const at = ranks.get(c.volume);
    if (at === undefined || at < previous)
      throw Error("目录顺序已变化，请先整理分卷");
    if (at <= rank) end++;
    previous = at;
  }
  const active = owner.runs.filter(
    (r) => r.turn && !r.turn.removed && !r.applied,
  );
  if (active.some((r) => r.turn?.newChapter && !r.turn.newChapter.declined))
    throw Error("请先处理待采用的新章候选");
  let start = end;
  while (start > 0) {
    const c = chapters[start - 1];
    if (
      c.volume !== volume ||
      c.body.trim() ||
      c.prosePlan?.summary.trim() ||
      c.prosePlan?.detail.trim() ||
      c.prosePlan?.planMeta ||
      c.formatted ||
      c.rich
    )
      break;
    if (
      c.step ||
      active.some(
        (r) =>
          r.revision && !r.revision.declined && r.revision.key === c.agentKey,
      )
    )
      throw Error("空白章节已有待处理的写作任务或改稿候选");
    start--;
  }
  const planned = input.map((row, i) => {
    const unknown = row.planMeta.characters.find((n) => !known.has(n));
    if (unknown)
      throw Error("出场人物不在人物表里：" + unknown + "。请先采用人物资料。");
    const chapterNo = start + i + 1;
    return {
      ...row,
      chapterNo,
      chapterId: String(chapterNo),
      filledBlank: start + i < end,
      previousTitle: start + i < end ? chapters[start + i].title : undefined,
    };
  });
  return { volume, volumeId: String(args.volumeId), planned };
}
export type PlanReview = ReturnType<typeof previewPlans>;
export function commitPlans(
  owner: Owner,
  cards: Card[],
  args: Args,
  review: PlanReview,
) {
  const fresh = previewPlans(owner, cards, args);
  if (JSON.stringify(fresh) !== JSON.stringify(review))
    throw Error("章纲或目录已变化，请重新预览");
  const current = owner.chapters[owner.index],
    now = Date.now();
  for (const item of fresh.planned) {
    const index = item.chapterNo - 1;
    const c = item.filledBlank
      ? owner.chapters[index]
      : { ...chapter(index + 1), created: now, volume: fresh.volume };
    const prosePlan: ChapterPlan = {
      summary: item.summary,
      detail: "",
      expanded: false,
      planMeta: item.planMeta,
    };
    Object.assign(c, { title: item.title, prosePlan, edited: now });
    if (!item.filledBlank) owner.chapters.splice(index, 0, c);
  }
  owner.index = current ? owner.chapters.indexOf(current) : 0;
}
