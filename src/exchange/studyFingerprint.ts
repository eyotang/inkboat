import type { book } from "../core/library.ts";
import { isStudyHash } from "../core/studyCheckpoint.ts";
import {
  currentFingerprint,
  storedContent,
  studyRevision,
  type StudyDigest,
} from "../core/studyFingerprint.ts";

type Book = ReturnType<typeof book>;
type Row = Record<string, unknown>;
function sorted(_key: string, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const row = value as Row;
  return Object.fromEntries(
    Object.keys(row)
      .sort()
      .map((k) => [k, row[k]]),
  );
}
// reference_import.rs versions the final project directory after merging
// any fields preserved from the source archive.
function version(row: Row, hash: StudyDigest, ordered = true) {
  const key = [row.title, row.chapters, row.updateTime];
  return hash(ordered ? JSON.stringify(key, sorted) : JSON.stringify(key));
}

export function validDirectoryVersion(row: Row, hash: StudyDigest) {
  return (
    row.fingerprintVersion == null ||
    (isStudyHash(row.fingerprintVersion) &&
      (row.fingerprintVersion === version(row, hash) ||
        row.fingerprintVersion === version(row, hash, false)))
  );
}

export function restoreFingerprint(b: Book, row: Row, hash: StudyDigest) {
  if (
    !b.studyProject ||
    (!isStudyHash(row.sourceHash) && !isStudyHash(row.normalizedHashV2)) ||
    !validDirectoryVersion(row, hash)
  )
    return;
  const revision = studyRevision(b, hash);
  if (
    row.inkboatContentRevision !== undefined &&
    row.inkboatContentRevision !== revision
  )
    return;
  if (
    row.inkboatContentRevision === undefined &&
    isStudyHash(row.contentHash) &&
    row.contentHash !== hash(storedContent(b))
  )
    return;
  const sourceHash = isStudyHash(row.sourceHash) ? row.sourceHash : undefined;
  const normalizedHashV2 = isStudyHash(row.normalizedHashV2)
    ? row.normalizedHashV2
    : undefined;
  if (sourceHash || normalizedHashV2)
    b.studyProject.fingerprint = { revision, sourceHash, normalizedHashV2 };
}

export function writeFingerprint(b: Book, row: Row, hash: StudyDigest) {
  const f = currentFingerprint(b, hash);
  row.contentHash = hash(storedContent(b));
  // Clear obsolete attributes even when merging into an older project.
  row.sourceHash = f?.sourceHash ?? null;
  row.normalizedHashV2 = f?.normalizedHashV2 ?? null;
  row.inkboatContentRevision = f?.revision;
  row.fingerprintVersion = version(row, hash);
}
export function refreshDirectoryVersion(row: Row, hash: StudyDigest) {
  row.fingerprintVersion = version(row, hash);
}
