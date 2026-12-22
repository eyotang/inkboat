import {indexProfile} from "./indexPacing.ts";
import type { book } from "./library.ts";
import type { studyPlan } from "./report.ts";

// A missing score is unknown, never a zero. Keep physical chapter numbers.
export function pacing(
  b: ReturnType<typeof book>,
  plan: ReturnType<typeof studyPlan>,
) {
  const analysis = new Map(
    plan.items.map((item) => [item.number, item.analysis]),
  );
  const curve = new Map(plan.review?.pacingCurve.map((p) => [p.chapterNo, p]));
  const hooks = new Map<string, number>();
  const rows = b.chapters.map((c, i) => {
    const no = i + 1,
      a = analysis.get(no),
      point = curve.get(no);
    const score = c.pace ?? a?.score ?? point?.score;
    const source = c.pace
      ? "手评"
      : a?.score
        ? "章节卡"
        : point
          ? "全书报告"
          : "未评";
    const tags = [
      ...new Set(a?.outline.flatMap((o) => o.tags.map((t) => t.text)) ?? []),
    ];
    for (const tag of tags) hooks.set(tag, (hooks.get(tag) ?? 0) + 1);
    return {
      no,
      title: c.title,
      score,
      source,
      tags,
      label: point?.label ?? "",
    };
  });
  const values = rows.flatMap((r) => (r.score ? [r.score] : []));
  const recovered =
    plan.review?.foreshadowLedger.filter((f) => f.status === "recovered") ?? [];
  const average = (list: number[]) =>
    list.length
      ? (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1)
      : "—";
  return {
    index:indexProfile(b,plan),
    rows,
    count: values.length,
    average: average(values),
    interval: average(recovered.map((f) => f.payoffChapter - f.plantChapter)),
    tags: Array.from(hooks)
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => name + " " + n + " 章")
      .join(" · "),
  };
}
export function comparePacing(
  left: ReturnType<typeof pacing>,
  right: ReturnType<typeof pacing>,
) {
  const display = (row: (typeof left.rows)[number] | undefined) =>
    !row
      ? "无此章"
      : row.title +
        "  " +
        (row.score
          ? "●".repeat(row.score) + " " + row.score + "/5 · " + row.source
          : "未评");
  return Array.from(
    { length: Math.max(left.rows.length, right.rows.length) },
    (_, i) => ({
      no: i + 1,
      left: display(left.rows[i]),
      right: display(right.rows[i]),
    }),
  );
}
