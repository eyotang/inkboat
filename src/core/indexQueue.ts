import {
  firstGroup,
  finishSlot,
  groupSize,
  indexRounds,
  type Result,
} from "./indexRounds.ts";
import type { book } from "./library.ts";
import type { StudyDigest } from "./studyFingerprint.ts";
import { isStudyHash } from "./studyCheckpoint.ts";
import { validModel } from "./modelProfiles.ts";
import { isRemote } from "./providers.ts";
import { indexRules, indexSchema } from "./indexContract.ts";
type Book = ReturnType<typeof book>;

// Stored separately from the library. The device records fingerprints and
// physical positions only, never a prompt, manuscript, model ID or credential.

export type IndexQueue = {
  version: 1 | 2;
  enqueuedAt?: number;
  history: string;
  work: ReturnType<typeof firstGroup>;
  scope: string;
  positions: number[];
  cursor: number;
  attempts: number;
  claimEnd?: true;
  completed: string;
};
export const queueKey = (id: number) => "study.index.queue.v1." + id;
export function localIndexModel(code: string) {
  return validModel(code) && !isRemote(code);
}
function scope(b: Book, code: string, positions: number[], hash: StudyDigest) {
  const pending = new Set(positions);
  return hash(
    JSON.stringify([
      code,
      indexRules,
      indexSchema,
      b.localBookId,
      b.name,
      b.archive?.source,
      b.archive?.batch,
      b.studyProject?.id,
      b.studyProject?.created,
      b.studyProject?.names,
      positions,
      b.chapters.map((c, i) => [
        c.studyChapterId,
        hash(JSON.stringify([c.title, c.body])),
        pending.has(i + 1) ? null : c.agentPace,
      ]),
    ]),
  );
}
export function queueIndex(
  b: Book,
  code: string,
  positions: number[],
  hash: StudyDigest,
  version: 1 | 2 = 2,
  enqueuedAt?: number,
): IndexQueue {
  if (
    !localIndexModel(code) ||
    !positions.length ||
    positions.some(
      (n, i) =>
        !Number.isSafeInteger(n) ||
        n < 1 ||
        n > b.chapters.length ||
        n <= (positions[i - 1] ?? 0),
    )
  )
    throw Error("章节索引任务无效");
  const base = scope(b, code, positions, hash);
  // Bind the approved retry policy to the preview. Never upgrade an old queue.
  const signature =
    version === 1
      ? base
      : hash(
          JSON.stringify([
            base,
            version,
            indexRounds,
            groupSize,
            ...(enqueuedAt === undefined ? [] : [enqueuedAt]),
          ]),
        );
  return {
    version,
    enqueuedAt,
    history: "",
    work: firstGroup(positions.length),
    scope: signature,
    positions,
    cursor: 0,
    attempts: 0,
    completed: signature,
  };
}
function indexed(b: Book, n: number, hash: StudyDigest) {
  const c = b.chapters[n - 1];
  const pace = c.agentPace;
  return pace?.key === hash(JSON.stringify({ 章题: c.title, 正文: c.body }))
    ? pace
    : undefined;
}
export function pendingPositions(q: IndexQueue) {
  if (q.version === 1) return q.positions.slice(q.cursor);
  const { retry, jobs, next } = q.work;
  return [...retry, ...jobs]
    .map((slot) => q.positions[slot.index])
    .concat(q.positions.slice(next));
}
export function advanceIndex(
  q: IndexQueue,
  b: Book,
  hash: StudyDigest,
  result: Result = "s",
  cut = false,
) {
  const n = q.positions[q.cursor];
  const card = result === "s" ? indexed(b, n, hash) : undefined;
  q.attempts = 0;
  delete q.claimEnd;
  if (q.version === 1) {
    q.completed = hash(JSON.stringify([q.completed, n, card ?? null]));
    q.cursor++;
    return { exhausted: result !== "s", pause: "" };
  }
  // Uppercase marks a shortened claim in a mixed batch. Include it in the
  // digest so recovery never has to assume all four slots belonged here.
  const code = cut ? result.toUpperCase() : result;
  q.completed = hash(JSON.stringify([q.completed, n, code, card ?? null]));
  q.history += code;
  const decision = finishSlot(q.work, q.positions.length, result, cut);
  q.cursor = q.work.jobs[0]?.index ?? q.positions.length;
  return decision;
}
export function restoreIndex(
  raw: string,
  b: Book,
  code: string,
  hash: StudyDigest,
) {
  const stale = () => {
    throw Error("原稿、索引或模型已变化，请重新预览缺少的章节");
  };
  let q: IndexQueue;
  try {
    q = JSON.parse(raw);
  } catch {
    return stale();
  }
  if (
    !q ||
    (q.version !== 1 && q.version !== 2) ||
    (q.enqueuedAt !== undefined &&
      (q.version !== 2 ||
        !Number.isSafeInteger(q.enqueuedAt) ||
        q.enqueuedAt < 0)) ||
    (q.version === 2 &&
      (typeof q.history !== "string" ||
        q.history.length > b.chapters.length * indexRounds ||
        /[^sfeSFE]/.test(q.history))) ||
    !isStudyHash(q.scope) ||
    !isStudyHash(q.completed) ||
    !Array.isArray(q.positions) ||
    q.positions.length > b.chapters.length ||
    !Number.isSafeInteger(q.cursor) ||
    q.cursor < 0 ||
    q.cursor > q.positions.length ||
    ![0, 1, 2].includes(q.attempts) ||
    (q.claimEnd !== undefined &&
      (q.claimEnd !== true || q.version !== 2 || !q.attempts)) ||
    !localIndexModel(code)
  )
    return stale();
  const expected = queueIndex(
    b,
    code,
    q.positions,
    hash,
    q.version,
    q.enqueuedAt,
  );
  if (q.scope !== expected.scope) return stale();
  // Derive the next claim from the outcomes. Never trust serialized slot
  // pointers or retry counts, even after an interrupted write.
  if (q.version === 1) {
    while (expected.cursor < q.cursor) advanceIndex(expected, b, hash);
  } else {
    for (const outcome of q.history) {
      if (expected.cursor >= expected.positions.length) return stale();
      const result = outcome.toLowerCase() as Result;
      const cut = result !== outcome;
      if (cut && expected.work.jobs.length < 2) return stale();
      advanceIndex(expected, b, hash, result, cut);
    }
  }
  if (expected.completed !== q.completed || expected.cursor !== q.cursor)
    return stale();
  // V2 records an in-flight request before sending. An interrupted request
  // did not finish, so repeat that slot. V1 retained a strict two-send cap.
  expected.attempts =
    q.version === 2 ? Math.max(0, q.attempts - 1) : q.attempts;
  if (q.claimEnd && expected.work.jobs.length < 2) return stale();
  // An exit between the library commit and the queue write must honor the
  // mixed batch boundary. An unsaved card instead gets a fresh claim.
  if (
    q.cursor < q.positions.length &&
    (indexed(b, q.positions[q.cursor], hash) || expected.attempts === 2)
  )
    advanceIndex(expected, b, hash, "s", q.claimEnd);
  return expected;
}
