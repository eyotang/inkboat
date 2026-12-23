// The reference implementation 2.1.3 agent-pi/extensions/prose-brief.ts. The local host
// supports the previous string plan and version-bound requests as well.
import { validChapterTitle } from "./agentTurns.ts";
type Args = Record<string, unknown>;
const label = { type: "string", minLength: 1, maxLength: 120 };
const list = (maxItems: number, maxLength: number) => ({
  type: "array",
  maxItems,
  items: { ...label, maxLength },
});
const chapterPlan = {
  type: "object",
  additionalProperties: false,
  required: ["summary"],
  properties: { summary: { ...label, maxLength: 400 }, beats: list(8, 160) },
};
export const briefFields = {
  standalone: { type: "string", enum: ["short_story", "text"] },
  plan: { anyOf: [chapterPlan, { ...label, maxLength: 3000 }] },
  facts: list(12, 250),
  selection: { ...label, maxLength: 6000 },
  original: { ...label, maxLength: 50000 },
  skillName: label,
  terms: list(8, 60),
  chapterNos: {
    type: "array",
    maxItems: 8,
    items: { type: "integer", minimum: 1 },
  },
  outlineIds: { type: "array", maxItems: 24, items: { type: "integer" } },
};
const text = (v: unknown, limit: number): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= limit && !v.includes("\0");
function texts(v: unknown, count: number, limit: number) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > count || v.some((s) => !text(s, limit)))
    throw Error("写作简报条目无效");
  return v as string[];
}
export type ProseOutline = { summary: string; beats: string[] };
export function proseOutline(plan: unknown): ProseOutline | undefined {
  if (plan === undefined) return;
  if (typeof plan === "string") {
    if (!text(plan, 3000)) throw Error("写作计划无效");
    return;
  }
  const p = plan as Args;
  if (
    !plan ||
    typeof plan !== "object" ||
    Array.isArray(plan) ||
    Object.keys(p).some((k) => k !== "summary" && k !== "beats") ||
    !text(p.summary, 400)
  )
    throw Error("章纲须填写 400 字以内的事件与停笔处");
  return {
    summary: p.summary.trim(),
    beats: texts(p.beats, 8, 160).map((v) => v.trim()),
  };
}
export function validateBrief(a: Args) {
  if (
    ["chapterId", "volumeId", "draftId", "standalone"].filter((k) =>
      Object.hasOwn(a, k),
    ).length !== 1
  )
    throw Error("请选择唯一的正文目标");
  if (a.title !== undefined && !validChapterTitle(a.title))
    throw Error("候选标题无效");
  const standalone = a.standalone;
  if (
    standalone !== undefined &&
    standalone !== "short_story" &&
    standalone !== "text"
  )
    throw Error("独立写作目标无效");
  if (
    a.chapterId !== undefined &&
    (typeof a.chapterId !== "string" || !/^[1-9]\d*$/.test(a.chapterId))
  )
    throw Error("章节编号无效");
  if (
    a.baseVersion !== undefined &&
    (!a.chapterId ||
      !Number.isSafeInteger(a.baseVersion) ||
      Number(a.baseVersion) < 0)
  )
    throw Error("章节版本无效");
  if (
    a.original !== undefined
      ? standalone !== "text" || !text(a.original, 50000)
      : standalone === "text"
  )
    throw Error("粘贴改稿需要作者提供的原文");
  if (
    a.selection !== undefined &&
    (!(a.chapterId || a.draftId) || !text(a.selection, 6000))
  )
    throw Error("请提供章节内的原文选段");
  if (a.skillName !== undefined && !text(a.skillName, 120))
    throw Error("技能无效");
  if (standalone && (a.terms || a.outlineIds || a.chapterNos))
    throw Error("独立文本不读取作品");
  if (a.volumeId !== undefined && !validChapterTitle(a.title))
    throw Error("请填写新章标题");
  proseOutline(a.plan);
  texts(a.quotes, 6, 500);
  texts(a.facts, 12, 250);
  texts(a.terms, 8, 60);
  for (const [key, limit] of [
    ["chapterNos", 8],
    ["outlineIds", 24],
  ] as const) {
    const ids = a[key];
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        ids.length > limit ||
        ids.some(
          (n) => !Number.isSafeInteger(n) || (key === "chapterNos" && n < 1),
        ))
    )
      throw Error("请提供有效的章节或大纲编号");
  }
}
// The native host numbers disjoint matches from one. Keep offsets only;
// a repeated single glyph can occur 150,000 times in a chapter.
export function passagePositions(text: string, selection: unknown) {
  if (typeof selection !== "string" || !selection.trim())
    throw Error("请提供原文选段");
  const starts: number[] = [];
  for (
    let at = text.indexOf(selection);
    at >= 0;
    at = text.indexOf(selection, at + selection.length)
  )
    starts.push(at);
  if (!starts.length) throw Error("找不到要修改的原文选段");
  return { text, selection, starts };
}
export function passageContext(
  source: ReturnType<typeof passagePositions>,
  occurrence: number,
  radius = 24,
) {
  const { text, selection, starts } = source;
  const start = starts[occurrence - 1];
  if (!Number.isSafeInteger(occurrence) || start === undefined)
    throw Error("选段位置无效");
  const end = start + selection.length;
  return {
    start,
    end,
    selection,
    occurrence,
    before: text
      .slice(Math.max(0, start - radius), start)
      .replace(/^[\uDC00-\uDFFF]/, ""),
    after: text.slice(end, end + radius).replace(/[\uD800-\uDBFF]$/, ""),
  };
}
export function passage(text: string, selection: unknown, occurrence?: number) {
  const source = passagePositions(text, selection);
  if (source.starts.length > 1 && occurrence === undefined)
    throw Error("选段在本章出现多次，请指定位置");
  return passageContext(source, occurrence ?? 1, 180);
}
export function replacePassage(
  body: string,
  selection: unknown,
  answer: unknown,
  occurrence?: number,
) {
  const { start, end } = passage(body, selection, occurrence);
  if (typeof answer !== "string" || !answer.trim()) throw Error("改稿选段为空");
  return body.slice(0, start) + answer + body.slice(end);
}
