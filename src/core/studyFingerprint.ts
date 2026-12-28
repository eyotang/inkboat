import type { book } from "./library.ts";
import type { StudyFingerprint } from "./studyCheckpoint.ts";
import { markdownToText, referenceContent } from "./referenceText.ts";

type Book = ReturnType<typeof book>;
export type StudyDigest = (text: string) => string;

// Include the chapter boundaries, order and titles, independent of progress or
// notes. A previously imported file must not mask a later manuscript edit.
export function studyRevision(b: Book, hash: StudyDigest) {
  return hash(
    JSON.stringify([b.name, b.chapters.map((c) => [c.title, hash(c.body)])]),
  );
}

export function currentFingerprint(b: Book, hash: StudyDigest) {
  const f = b.studyProject?.fingerprint;
  return f && f.revision === studyRevision(b, hash) ? f : undefined;
}

export function fileFingerprint(
  b: Book,
  name: string,
  hash: StudyDigest,
): StudyFingerprint {
  const raw = b.chapters.map((c) => c.body).join("");
  const text = /\.(md|markdown)$/i.test(name) ? markdownToText(raw) : raw;
  const compact = referenceContent(text);
  return {
    revision: studyRevision(b, hash),
    sourceHash: text.trim() ? hash(text) : undefined,
    normalizedHashV2: compact ? hash(compact) : undefined,
  };
}

export function storedContent(b: Book) {
  return b.chapters.map((c) => (c.title + c.body).replace(/\s/g, "")).join("");
}

// Exact comparison is separate from provenance. A normalized digest cannot
// establish field boundaries, and stored metadata may predate an edit.
export function matchStudy(b: Book, candidate: Book, incoming?: StudyFingerprint, _hash?: StudyDigest) {
  const saved = b.studyProject?.fingerprint;
  if (b.chapters.length !== candidate.chapters.length ||
      !b.chapters.every((c, i) => {
        const next = candidate.chapters[i];
        return c.title === next.title && c.body === next.body && c.volume === next.volume;
      })) return 0;
  return b.name === candidate.name && incoming?.sourceHash &&
    saved?.sourceHash === incoming.sourceHash && saved.revision === incoming.revision ? 3 : 1;
}
