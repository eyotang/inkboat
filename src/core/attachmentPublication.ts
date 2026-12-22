import { book, chapter } from "./library.ts";
import type { AttachmentRecord } from "./attachments.ts";
import type { ResearchTask } from "./researchTask.ts";
import { stageStudySource } from "./studyImport.ts";
import {
  storedContent,
  studyRevision,
  type StudyDigest,
} from "./studyFingerprint.ts";
import { studyPlan } from "./report.ts";
import { addStudyAnswer } from "./breakdown.ts";
import {
  parseChapter,
  paragraphs,
  readJSON,
  reportResult,
} from "./analysis.ts";
import type { Run } from "./writing.ts";
type Book = ReturnType<typeof book>;

// A publication is bound to one version of one thread-local attachment.
// Never put the attachment key, thread or file path into a portable project.
export function linkKey(
  scope: string,
  row: AttachmentRecord,
  hash: StudyDigest,
) {
  return hash(JSON.stringify([scope, row.id, row.revision, row.headingStyle]));
}
export function sameCatalog(a: Book, b: Book) {
  return (
    !!a.studySource &&
    a.chapters.length === b.chapters.length &&
    a.chapters.every((c, i) => {
      const x = b.chapters[i];
      return (
        c.title === x.title &&
        (c.body === x.body ||
          paragraphs(c.body).join("\n") === paragraphs(x.body).join("\n"))
      );
    })
  );
}
export function* publication(
  source: Book,
  file: AttachmentRecord,
  link: string,
  hash: StudyDigest,
) {
  if (!source.chapters.length || source.chapters.length > 20000)
    throw Error("拆书工作台仅支持 1 至 20000 章");
  const project = book(1);
  project.name = source.name;
  project.chapters = source.chapters.map((c, i) => ({
    ...chapter(i + 1),
    title: c.title,
    body: c.body,
    volume: c.volume,
  }));
  const prefix =
    file.headingStyle === "auto"
      ? ""
      : JSON.stringify({ headingStyle: file.headingStyle }) + "\n";
  yield* stageStudySource(project, {
    revision: studyRevision(project, hash),
    sourceHash: hash(prefix + file.text),
    normalizedHashV2: hash(storedContent(project)),
  });
  project.studyProject!.attachmentLinks = [link];
  return project;
}
// Copy only verified chapter analyses. A report belongs to exactly the set
// of analyses it summarized, including the original absolute chapter numbers.
export function publishAnswers(
  project: Book,
  task: ResearchTask,
  hash: StudyDigest,
  only?: number,
) {
  if (task.kind !== "breakdown" || !("attachmentId" in task.target)) return;
  const time = Math.max(
    Date.parse(project.studyProject?.updated ?? "") || 0,
    task.created,
  );
  const meta = (taskName: Run["task"]): Run => ({
    model: task.model,
    task: taskName,
    applied: false,
    time,
    inputTokens: 0,
    outputTokens: 0,
    output: "",
  });
  let matched = true;
  for (const item of task.chapters) {
    if (only && item.number !== only) continue;
    const c = project.chapters[item.number - 1];
    if (
      !c ||
      !item.output ||
      c.title !== item.title ||
      item.key !== hash(JSON.stringify({ 章题: c.title, 正文: c.body }))
    ) {
      matched = false;
      continue;
    }
    const analysis = parseChapter(
      readJSON(item.output),
      paragraphs(c.body).length,
    );
    const previous = project.runs.find(
      (r) =>
        r.task === "拆解" &&
        r.study === item.key &&
        (r.studyId ?? 0) === (c.studyId ?? 0),
    );
    if (previous || c.studyWork) {
      if (
        !previous ||
        c.studyWork ||
        previous.output !== JSON.stringify(analysis)
      )
        matched = false;
      continue;
    }
    addStudyAnswer(
      project,
      { number: item.number, key: item.key, source: c, text: "", task: "拆解" },
      meta("拆解"),
      JSON.stringify(analysis),
    );
  }
  if (!matched || only || !task.report) return;
  const plan = studyPlan(project, hash);
  if (
    plan.workbenchReview ||
    plan.covered.length !== task.chapters.length ||
    !plan.covered.every((n, i) => task.chapters[i].number === n) ||
    !reportResult(task.report, plan.covered)
  )
    return;
  addStudyAnswer(
    project,
    { number: 0, key: plan.structuredKey, text: "", task: "全书报告" },
    meta("全书报告"),
    task.report,
  );
}
