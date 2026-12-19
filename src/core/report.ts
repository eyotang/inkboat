import type { Run } from "./writing.ts";
export function studyPlan(
  book: {
    name: string;
    chapters: { title: string; body: string }[];
    runs: Run[];
  },
  hash: (s: string) => string,
) {
  const reports = new Map<string, string>();
  for (const r of book.runs)
    if (r.study && r.task === "拆解" && !reports.has(r.study))
      reports.set(r.study, r.output);
  let left: { text: string } | undefined;
  const items = book.chapters
    .filter((c) => c.body.trim())
    .map((c) => {
      const text = JSON.stringify({ 章题: c.title, 正文: c.body });
      const output = reports.get(hash(text));
      if (!output && !left) left = { text };
      return { title: c.title, output };
    });
  const done = items.filter((x) => x.output).length;
  const summary = JSON.stringify(
    items.map((x) => ({ 章题: x.title, 拆解: x.output })),
  );
  function markdown() {
    if (!done) return "";
    const key = hash(summary);
    const full =
      !left &&
      book.runs.find((r) => r.task === "全书报告" && r.study === key)?.output;
    return (
      [
        "# " + book.name + " · 拆书报告",
        "已拆解 " + done + " / " + items.length + " 章",
        ...(full ? ["## 全书报告", full] : []),
        ...items.flatMap((item, i) =>
          item.output ? ["## " + (i + 1) + ". " + item.title, item.output] : [],
        ),
      ].join("\n\n") + "\n"
    );
  }
  return { left, done, count: items.length, summary, markdown };
}
