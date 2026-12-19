import type { Run } from "./writing.ts";
type Source = { title: string; body: string; studyId?: number };
type StudyBook = { name: string; chapters: Source[]; runs: Run[] };
export function claimStudy(book: StudyBook, chapter: Source) {
  if (!book.chapters.includes(chapter)) throw Error("拆解章节已移除");
  if (chapter.studyId) return chapter.studyId;
  const used = new Set([...book.chapters, ...book.runs].map((x) => x.studyId));
  let id = 1;
  while (used.has(id)) id++;
  chapter.studyId = id;
  return id;
}
export function studyPlan(book: StudyBook, hash: (s: string) => string) {
  const reports = new Map<string, string>();
  for (const r of book.runs) {
    if (r.task !== "拆解" || !r.study) continue;
    const k = (r.studyId ?? 0) + ":" + r.study;
    if (!reports.has(k)) reports.set(k, r.output);
  }
  const counts = new Map<string, number>();
  const rows = book.chapters.flatMap((chapter, index) => {
    if (!chapter.body.trim()) return [];
    const text = JSON.stringify({ 章题: chapter.title, 正文: chapter.body });
    const key = hash(text);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return [{ chapter, number: index + 1, key, text }];
  });
  let left: { text: string; chapter: Source } | undefined;
  const items = rows.map(({ chapter, number, key, text }) => {
    const output = chapter.studyId
      ? reports.get(chapter.studyId + ":" + key)
      : counts.get(key) === 1
        ? reports.get("0:" + key)
        : undefined;
    if (!output && !left) left = { text, chapter };
    return { title: chapter.title, number, output };
  });
  const done = items.filter((x) => x.output).length;
  const summary = JSON.stringify(
    items.map((x) => ({ 章题: x.title, 拆解: x.output })),
  );
  const summaryKey = rows.some((x) => x.chapter.studyId)
    ? hash(
        JSON.stringify([summary, rows.map((x) => [x.chapter.studyId, x.key])]),
      )
    : hash(summary);
  function markdown() {
    if (!done) return "";
    const key = summaryKey;
    const full =
      !left &&
      book.runs.find((r) => r.task === "全书报告" && r.study === key)?.output;
    return (
      [
        "# " + book.name + " · 拆书报告",
        "已拆解 " + done + " / " + items.length + " 章",
        ...(full ? ["## 全书报告", full] : []),
        ...items.flatMap((item) =>
          item.output
            ? ["## " + item.number + ". " + item.title, item.output]
            : [],
        ),
      ].join("\n\n") + "\n"
    );
  }
  return { left, done, count: items.length, summary, summaryKey, markdown };
}
