import { generatedCard, restoreGeneratedCard } from "./generatedCard.ts";
import type { Library } from "../core/library.ts";
import type { Run } from "../core/writing.ts";

type Book = Library["books"][number];
type Chapter = Book["chapters"][number];
type Row = Record<string, any>;
// A manuscript can carry its own notes and analysis. It must never become
// a reference project just because the author analysed one chapter.
function studyRun(row: Run): Run {
  if (
    !row ||
    !row.study ||
    !["拆解", "全书报告"].includes(row.task) ||
    typeof row.output !== "string" ||
    typeof row.model !== "string" ||
    !Number.isFinite(row.time)
  )
    throw Error("拆书结果无效");
  const { task, model, output, time, study, studyId, studyPart } = row;
  return {
    task,
    model,
    output,
    time,
    study,
    studyId,
    studyPart,
    applied: false,
    inputTokens: 0,
    outputTokens: 0,
  };
}
export function writeManuscriptStudy(
  record: Row,
  book: Book,
  ids: (number | string)[],
) {
  const runs = book.runs
    .filter((r) => r.study && (r.task === "拆解" || r.task === "全书报告"))
    .map(studyRun);
  const chapters = book.chapters.flatMap((c, i) =>
    c.studyNotes || c.studyId || c.pace || c.studyWork || c.agentPace?.document
      ? [
          {
            chapterId: ids[i],
            studyId: c.studyId,
            notes: c.studyNotes,
            pace: c.pace,
            work: c.studyWork,
            agentCard: generatedCard(c),
          },
        ]
      : [],
  );
  if (chapters.length || runs.length || book.studyNotes)
    record.inkboatStudy = {
      version: 1,
      chapters,
      runs,
      notes: book.studyNotes,
    };
  else if (record.inkboatStudy?.version === 1) delete record.inkboatStudy;
}
export function restoreManuscriptStudy(record: Row, book: Book) {
  const data = record.inkboatStudy;
  if (data?.version !== 1) return;
  if (!Array.isArray(data.chapters) || !Array.isArray(data.runs))
    throw Error("拆书手记格式异常");
  const targets = new Map(
    book.chapters.map((c) => [
      String(
        (c as Chapter & { legacy: { chapter: { id: number } } }).legacy.chapter
          .id,
      ),
      c,
    ]),
  );
  const seen = new Set<string>();
  for (const item of data.chapters) {
    const key = String(item?.chapterId);
    if (seen.has(key)) throw Error("拆书手记章节重复");
    seen.add(key);
    const c = targets.get(key);
    if (!c) continue;
    c.studyId = item.studyId;
    c.studyNotes = item.notes;
    c.studyWork = item.work;
    c.pace = item.pace;
    restoreGeneratedCard(c, item.agentCard);
  }
  book.studyNotes = data.notes;
  book.runs.push(...data.runs.map(studyRun));
}
