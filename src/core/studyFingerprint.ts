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

export function matchStudy(
  b: Book,
  candidate: Book,
  incoming: StudyFingerprint,
  hash: StudyDigest,
) {
  const cached = b.studyProject?.fingerprint;
  // Ordinary non-matches do not need a second full read of a large manuscript.
  if (
    cached &&
    cached.normalizedHashV2 &&
    cached.normalizedHashV2 !== incoming.normalizedHashV2 &&
    (!incoming.sourceHash || cached.sourceHash !== incoming.sourceHash) &&
    b.name !== candidate.name
  )
    return 0;
  const saved = currentFingerprint(b, hash);
  if (incoming.sourceHash && saved?.sourceHash === incoming.sourceHash)
    return 3;
  const key = incoming.normalizedHashV2;
  if (!key) return 0;
  if (saved?.normalizedHashV2 === key || hash(storedContent(b)) === key)
    return 2;
  if (!saved?.normalizedHashV2 && b.name === candidate.name) {
    const legacy = b.chapters
      .map((c) => c.title + "\n" + c.body + "\n")
      .join("\n");
    if (hash(referenceContent(legacy)) === key) return 1;
  }
  return 0;
}
