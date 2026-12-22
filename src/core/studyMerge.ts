import { decode, sameJson, type Library } from "./library.ts";
import { identify } from "./bookIds.ts";

type Book = Library["books"][number];

// Keep existing book object identities for editors and active jobs. We can
// incorporate new studies, never silently replace an edited or deleted book.
export function appendStudy(
  current: Library,
  external: Library | undefined,
  candidate: Book,
  find: (books: Book[]) => Book | undefined,
) {
  const next = receiveStudies(current, external);
  if (!next) return;
  const existing = find(next.books);
  if (!existing) {
    next.books.push(candidate);
    identify(next);
  }
  if (next.books.length > 1) delete next.starterId;
  return { next, book: existing ?? candidate, reused: !!existing };
}

export function receiveStudies(current: Library, external?: Library) {
  const next = { ...current, books: current.books.slice() };
  if (external) {
    const length = current.books.length;
    const added = external.books.slice(length);
    const prefix = {
      ...external,
      books: external.books.slice(0, length),
      lastBookId: current.lastBookId,
      index: current.index,
      starterId: current.starterId,
    };
    const comparable = (value: Library) => decode(JSON.stringify(value));
    if (
      external.books.length < length ||
      added.some((book) => !book.studySource) ||
      !sameJson(comparable(prefix), comparable(current))
    )
      return;
    next.books.push(...added);
    next.lastBookId = Math.max(current.lastBookId, external.lastBookId);
  }
  if (next.books.length > 1) delete next.starterId;
  return next;
}

// Apply only append-only study runs, analysis checkpoints and project metadata.
// Validate every book before modifying the first one. Existing editor references
// must survive a refresh, including those held by open chapter views.
export function receiveStudyProgress(current: Library, external: Library) {
  if (external.books.length < current.books.length) return;
  const before = decode(JSON.stringify(current));
  const patches: (() => void)[] = [];
  const comparison = { ...external, books: external.books.slice() };
  for (const [i, old] of before.books.entries()) {
    const incoming = external.books[i],
      owner = current.books[i];
    const added = incoming.runs.length - old.runs.length;
    if (
      incoming.localBookId !== old.localBookId ||
      added < 0 ||
      incoming.chapters.length !== old.chapters.length ||
      !sameJson(incoming.runs.slice(added), old.runs)
    )
      return;
    const runs = incoming.runs.slice(0, added);
    if (
      runs.some((r) => !r.study || (r.task !== "拆解" && r.task !== "全书报告"))
    )
      return;
    if (added)
      patches.push(() => {
        owner.runs = [...runs, ...owner.runs];
      });
    const check = {
      ...incoming,
      runs: old.runs,
      chapters: incoming.chapters.slice(),
    };
    for (const [j, chapter] of old.chapters.entries()) {
      const next = incoming.chapters[j];
      if (chapter.studyId && chapter.studyId !== next.studyId) return;
      if (
        chapter.studyId === next.studyId &&
        sameJson(chapter.studyWork, next.studyWork) &&
        sameJson(chapter.agentPace, next.agentPace) &&
        chapter.studyIndexKey === next.studyIndexKey
      )
        continue;
      if (
        next.studyId !== chapter.studyId &&
        !runs.some((r) => r.studyId === next.studyId)
      )
        return;
      check.chapters[j] = {
        ...next,
        studyId: chapter.studyId,
        studyWork: chapter.studyWork,
        studyIndexKey: chapter.studyIndexKey,
        agentPace: chapter.agentPace,
      };
      patches.push(() => {
        const target = owner.chapters[j];
        if (next.agentPace) target.agentPace = next.agentPace;
        else delete target.agentPace;
        if (next.studyIndexKey) target.studyIndexKey = next.studyIndexKey;
        else delete target.studyIndexKey;
        if (next.studyId) target.studyId = next.studyId;
        if (next.studyWork) target.studyWork = next.studyWork;
        else delete target.studyWork;
      });
    }
    const meta = incoming.studyProject;
    if (meta && old.studyProject && added) {
      check.studyProject = {
        ...meta,
        names: old.studyProject.names,
        updated: old.studyProject.updated,
      };
      patches.push(() => {
        owner.studyProject!.names = meta.names;
        owner.studyProject!.updated = meta.updated;
      });
    }
    comparison.books[i] = check;
  }
  const next = receiveStudies(current, comparison);
  if (!next) return;
  for (const patch of patches) patch();
  return next;
}
