import { studyWords } from "./studyWork.ts";
import { matchStudy, type StudyDigest } from "./studyFingerprint.ts";
import type { StudyFingerprint } from "./studyCheckpoint.ts";
import type { book } from "./library.ts";
import { newStudyProject, nextStudyId } from "./studyCheckpoint.ts";
type Book = ReturnType<typeof book>;

export function* stageStudySource(owner: Book, fingerprint?: StudyFingerprint) {
  owner.localBookId = 0;
  owner.studySource = true;
  owner.studyProject = newStudyProject();
  if (fingerprint) owner.studyProject.fingerprint = fingerprint;
  const total = owner.chapters.length;
  for (let i = 0; i < total; i++) {
    owner.chapters[i].studyChapterId = nextStudyId();
    if ((i + 1) % 8 === 0 && i + 1 < total)
      yield Math.round((100 * (i + 1)) / total);
  }
}

// Compare current chapter text, so an edit cannot reuse a stale import fingerprint.
export function existingStudy(
  books: Book[],
  candidate: Book,
  completed: (item: Book) => number,
  incoming?: { fingerprint: StudyFingerprint; hash: StudyDigest },
) {
  const compact = (s: string) => s.replace(/\s/g, "");
  const parts: string[] = [];
  const part = (i: number) => {
    const chapter = candidate.chapters[i];
    return (parts[i] ??= compact(chapter.title + chapter.body));
  };
  let best: Book | undefined,
    count = -1,
    rank = 0;
  for (const item of books) {
    if (!item.studySource) continue;
    let priority = incoming
      ? matchStudy(item, candidate, incoming.fingerprint, incoming.hash)
      : 0;
    if (
      !priority &&
      item.chapters.length === candidate.chapters.length &&
      item.chapters.every((c, i) => compact(c.title + c.body) === part(i))
    )
      priority = 2;
    if (!priority || priority < rank) continue;
    const score = completed(item);
    if (priority > rank || score > count) {
      best = item;
      rank = priority;
      count = score;
    }
  }
  return best;
}
export function studyImportSummary(owner: Book, state: string) {
  const meta = owner.studyProject;
  const words = owner.chapters.reduce((sum, c) => sum + studyWords(c.body), 0);
  const done = state === "已完成",
    failed = state === "失败";
  return {
    title: owner.name,
    author: meta?.author || "未知作者",
    stats: [
      [
        "总字数",
        words >= 10000 ? (words / 10000).toFixed(1) + " 万字" : words + " 字",
      ],
      ["章节数", owner.chapters.length + " 章"],
      ["主要角色", (meta?.names.length ?? 0) + " 人"],
      ["情感基调", meta?.mood || "待分析"],
    ],
    tags: meta?.tags.length ? meta.tags : ["大纲拆解", "节奏分析", "角色关系"],
    stage: done ? "拆解完成" : failed ? "拆解失败" : "项目已创建",
    progress: done ? "已完成" : failed ? "失败，可重试" : "待拆解",
    description: done
      ? "AI 已完成拆解，当前结果来自真实项目状态。"
      : failed
        ? "拆解任务已中断，可进入工作台查看失败章节并重试。"
        : "项目已创建，您可以直接进入工作台发起拆解，也可以稍后在拆书历史中继续处理。",
  };
}
