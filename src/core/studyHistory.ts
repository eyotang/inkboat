import type { Library } from "./library.ts";
import type { studyPlan } from "./report.ts";
import { checkpointState, studyPercent } from "./studyWork.ts";

type Book = Library["books"][number];

export function historyProgress(
  owner: Book,
  plan: ReturnType<typeof studyPlan>,
  live: readonly Book["chapters"][number][],
  elsewhere: boolean,
) {
  const count = plan.count;
  let done = 0,
    indexed = 0,
    failed = false,
    running = elsewhere;
  for (const item of plan.items) {
    const chapter = owner.chapters[item.number - 1];
    const status = checkpointState(chapter, item.key);
    if (chapter.studyIndexKey === item.key) indexed++;
    if (status === "pending" && live.includes(chapter)) running = true;
    else if (status) failed = true;
    else if (item.analysis) done++;
  }
  const state = running
    ? "拆解中"
    : failed
      ? "失败"
      : done && done === count
        ? "已完成"
        : "待拆解";
  const meta = owner.studyProject;
  const updated = owner.runs.reduce(
    (time, r) => (r.study ? Math.max(time, r.time) : time),
    Date.parse(meta?.updated || meta?.created || "") || 0,
  );
  const percent = count ? Math.floor((done * 100) / count) : 0;
  const progress = indexed
    ? "已生成 " + indexed + "/" + count + " 章的章节卡"
    : "已拆解 " + done + " / " + count + " 章 · " + studyPercent(done, count);
  return { state, updated, percent, done, count, indexed, progress };
}

export function historyEntry(
  b: Book,
  title: string,
  progress: ReturnType<typeof historyProgress>,
) {
  const tags = b.studyProject?.tags.length
    ? b.studyProject.tags
    : (b.profile?.tags ?? []);
  const author = b.studyProject?.author || "未知作者";
  const terms = [title, author, String(b.studyProject?.id ?? ""), ...tags].map(
    (v) => v.toLowerCase(),
  );
  return { ...progress, b, title, author, tags, terms };
}

export function filterHistory(
  entries: ReturnType<typeof historyEntry>[],
  query: string,
) {
  const term = query.trim().toLowerCase();
  return term
    ? entries.filter((entry) =>
        entry.terms.some((field) => field.includes(term)),
      )
    : entries;
}
