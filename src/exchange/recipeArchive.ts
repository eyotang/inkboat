import { validRecipe, type StudyRecipe } from "../core/studyRecipes.ts";
import { projectId, type StudyProject } from "../core/studyCheckpoint.ts";

type Row = Record<string, any>;
export function readRecipes(records: Row[]) {
  const projects = new Map<number, StudyRecipe[]>();
  const seen = new Set<string>();
  for (const row of records) {
    const id = row?.key,
      v = row?.value;
    if (
      typeof id !== "string" ||
      !id.startsWith("recipe:breakdown:") ||
      !v ||
      typeof v.deletedAt === "number" ||
      v.id !== id ||
      seen.has(id)
    )
      continue;
    const pid = Number(id.split(":")[2]);
    if (
      !projectId(pid) ||
      (v.bookId != null && v.bookId !== "breakdown:" + pid)
    )
      continue;
    if (!Array.isArray(v.steps)) continue;
    const recipe: StudyRecipe = {
      id,
      title: v.title,
      createdAt: Number.isFinite(v.createdAt) ? v.createdAt : 0,
      steps: v.steps.map((s: Row) => ({
        position: s?.position,
        tasks: s?.tasks,
      })),
    };
    if (!validRecipe(recipe, pid)) continue;
    seen.add(id);
    if (!projects.has(pid)) projects.set(pid, []);
    projects.get(pid)!.push(recipe);
  }
  for (const rows of projects.values())
    rows.sort((a, b) => a.createdAt - b.createdAt);
  return projects;
}
// Only change the original row's deletion timestamp. Keep unknown fields,
// private notes, other projects and non-recipe author records byte-for-byte
// when no recipe was removed.
export function writeRecipeDeletions(
  files: Record<string, Uint8Array>,
  books: { studyProject?: StudyProject }[],
) {
  const path = "idb/agent-author.json";
  const removed = new Map<string, number>();
  for (const b of books)
    for (const r of b.studyProject?.recipes ?? [])
      if (r.deletedAt !== undefined && validRecipe(r, b.studyProject!.id))
        removed.set(r.id, r.deletedAt);
  if (!removed.size || !files[path]) return;
  const table = JSON.parse(new TextDecoder().decode(files[path]));
  if (
    table?.db !== "ew-agent-author" ||
    table.store !== "records" ||
    !Array.isArray(table.records)
  )
    return;
  let changed = false;
  for (const row of table.records) {
    if (
      !removed.has(row?.key) ||
      row.value?.id !== row.key ||
      typeof row.value.deletedAt === "number"
    )
      continue;
    row.value.deletedAt = removed.get(row.key);
    changed = true;
  }
  if (changed) files[path] = new TextEncoder().encode(JSON.stringify(table));
}
