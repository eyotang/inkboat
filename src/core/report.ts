import type { Run } from "./writing.ts";
import { reportPackets } from "./studySections.ts";
import {
  chapterResult,
  chapterText,
  reportResult,
  reportText,
} from "./analysis.ts";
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
    return {
      title: chapter.title,
      key,
      chapter,
      number,
      output,
      analysis: chapterResult(output, chapter.body),
    };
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
  // Structured reports cite absolute chapter numbers, including gaps.
  const numbers = items.map((x) => x.number);
  const structuredKey = hash(JSON.stringify([summaryKey, numbers]));
  const findReport = (key: string) =>
    left
      ? undefined
      : book.runs.find((r) => r.task === "全书报告" && r.study === key)?.output;
  const structured = findReport(structuredKey);
  const prose = findReport(summaryKey);
  const full = structured ?? prose;
  const review = reportResult(structured, numbers);
  let packets: ReturnType<typeof reportPackets> | undefined;
  const sections = () =>
    (packets ??= reportPackets(items, structuredKey, hash, book.runs));
  function markdown() {
    if (!done) return "";
    return (
      [
        "# " + book.name + " · 拆书报告",
        "已拆解 " + done + " / " + items.length + " 章",
        ...(full ? ["## 全书报告", review ? reportText(review) : full] : []),
        ...(structured && prose ? ["## 文字汇总", prose] : []),
        ...sections().flatMap((part) =>
          part.review
            ? [
                "## " + part.label + " · 第" + part.numbers.join("、") + "章",
                reportText(part.review),
              ]
            : [],
        ),
        ...items.flatMap((item) =>
          item.output
            ? [
                "## " + item.number + ". " + item.title,
                item.analysis ? chapterText(item.analysis) : item.output,
              ]
            : [],
        ),
      ].join("\n\n") + "\n"
    );
  }
  return {
    left,
    done,
    count: items.length,
    summary,
    summaryKey,
    structuredKey,
    sections,
    items,
    full,
    review,
    markdown,
  };
}
