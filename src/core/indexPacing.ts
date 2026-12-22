import { indexContext } from "./indexContext.ts";
import type { book } from "./library.ts";
import type { studyPlan } from "./report.ts";
import type { PaceCard } from "./studyCheckpoint.ts";

export type Point = { no: number; title: string; card?: PaceCard };
function types(list: string[]) {
  const counts = new Map<string, number>();
  for (const t of list) counts.set(t, (counts.get(t) ?? 0) + 1);
  return Array.from(counts, ([type, count]) => ({ type, count })).sort(
    (a, b) => b.count - a.count || (a.type < b.type ? -1 : 1),
  );
}
export function summarize(points: Point[]) {
  const cards = points.flatMap((p) => (p.card ? [p.card] : []));
  const hooks = cards.flatMap((c) => (c.endHook ? [c.endHook.type] : []));
  const ratio = (v: number) =>
    cards.length ? Math.round((v / cards.length) * 100) / 100 : 0;
  let longestPayoffGap = { length: 0, from: 0, to: 0 },
    run = 0,
    previous = 0;
  for (const { no, card } of points) {
    if (previous + 1 !== no) run = 0;
    run = card?.payoffCount === 0 ? run + 1 : 0;
    if (run > longestPayoffGap.length)
      longestPayoffGap = { length: run, from: no - run + 1, to: no };
    previous = no;
  }
  return {
    totalChapters: points.length,
    indexedChapters: cards.length,
    longestPayoffGap,
    payoffsPerChapter: ratio(cards.reduce((n, c) => n + c.payoffCount, 0)),
    infoPerChapter: ratio(cards.reduce((n, c) => n + c.info, 0)),
    endHookRate: ratio(hooks.length),
    endHookTypes: types(hooks),
    payoffTypes: types(cards.flatMap((c) => c.payoffTypes)),
  };
}
export function indexProfile(
  b: ReturnType<typeof book>,
  plan: ReturnType<typeof studyPlan>,
) {
  const keys = new Map(plan.items.map((i) => [i.number, i.key]));
  const order = new Map<number, number>();
  const points = b.chapters.map((c, i) => {
    if (c.studyChapterId) order.set(c.studyChapterId, i);
    return {
      no: i + 1,
      title: c.title,
      card:
        c.agentPace && c.agentPace.key === keys.get(i + 1)
          ? c.agentPace
          : undefined,
    };
  });
  const distances = (b.studyProject?.paidThreads ?? []).flatMap(
    ([from, to]) => {
      const x = order.get(from),
        y = order.get(to);
      return x === undefined || y === undefined ? [] : [y - x];
    },
  );
  const local = indexContext();
  for (const p of points) local.add(p.card, p.no);
  distances.push(...local.distances);
  return {
    points,
    summary: summarize(points),
    opening: points.filter((p) => p.card).slice(0, 3),
    interval: distances.length
      ? (distances.reduce((a, b) => a + b, 0) / distances.length).toFixed(1)
      : "—",
  };
}
type Summary = ReturnType<typeof summarize>;
export function findings(a: Summary, b: Summary) {
  const out: string[] = [];
  if (!a.indexedChapters)
    out.push("本书缺少有效章节卡，请先生成缺少的章节卡。");
  if (!b.indexedChapters)
    out.push("对标书缺少有效章节卡，请先生成缺少的章节卡。");
  if (out.length) return out;
  const gap = a.longestPayoffGap,
    other = b.longestPayoffGap.length;
  if (gap.length > other + 1)
    out.push(
      `第 ${gap.from}–${gap.to} 章连续 ${gap.length} 章没有爽点，对标书最长只空 ${other} 章。`,
    );
  if (a.payoffsPerChapter + 0.3 < b.payoffsPerChapter)
    out.push(
      `爽点密度每章 ${a.payoffsPerChapter.toFixed(2)} 个，对标书 ${b.payoffsPerChapter.toFixed(2)} 个。`,
    );
  if (a.endHookRate + 0.15 < b.endHookRate)
    out.push(
      `章末留钩子的章节占 ${Math.round(a.endHookRate * 100)}%，对标书 ${Math.round(b.endHookRate * 100)}%。`,
    );
  const total = a.endHookTypes.reduce((s, t) => s + t.count, 0),
    top = a.endHookTypes[0];
  if (total >= 5 && top.count / total >= 0.6)
    out.push(
      `章末钩子 ${Math.round((top.count / total) * 100)}% 都是${top.type}钩，类型单一。`,
    );
  if (a.infoPerChapter > b.infoPerChapter * 1.8 && a.infoPerChapter >= 3)
    out.push(
      `每章新信息 ${a.infoPerChapter.toFixed(1)} 条，对标书 ${b.infoPerChapter.toFixed(1)} 条，可能在倾泻设定。`,
    );
  return out.length
    ? out
    : ["爽点密度、章末钩子与信息释放和对标书接近，没有明显差距。"];
}
