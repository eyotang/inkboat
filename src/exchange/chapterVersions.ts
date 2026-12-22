import { versionNumber, type VersionMeta } from "../core/chapterVersions.ts";

type Row = Record<string, any>;
// Do not carry a foreign service ID, draft ID or arbitrary extension into
// the local chapter. The unmodified archive still owns the original row.
export function importedVersion(row: Row): VersionMeta {
  const result: VersionMeta = {};
  for (const key of [
    "title",
    "remark",
    "source",
    "modelCode",
    "versionName",
  ] as const)
    if (typeof row[key] === "string") result[key] = row[key];
  if (
    versionNumber(row.createdAt) &&
    Number.isFinite(new Date(row.createdAt).getTime())
  )
    result.createdAt = row.createdAt;
  const base = row.remoteVersion ?? row.contentVersion;
  if (versionNumber(base)) result.remoteVersion = base;
  const review = row.reviewSnapshot;
  if (
    review &&
    typeof review.requiresAction === "boolean" &&
    Array.isArray(review.issues) &&
    review.issues.every(
      (issue: Row) =>
        typeof issue?.message === "string" &&
        typeof issue.blocking === "boolean",
    )
  )
    result.reviewSnapshot = {
      requiresAction: review.requiresAction,
      issues: review.issues.map(({ message, blocking }: Row) => ({
        message,
        blocking,
      })),
    };
  return result;
}
export function importedHistory(versions: Row[], draft: Row | undefined) {
  return {
    ...(versionNumber(draft?.remoteVersion)
      ? { versionBase: draft?.remoteVersion }
      : {}),
    history: versions.map((v) => v.textContent),
    versionMeta: versions.map(importedVersion),
    formats: versions.map((v) =>
      v.contentJson?.type === "doc"
        ? { body: v.textContent, doc: v.contentJson }
        : null,
    ),
  };
}
