// A recipe's ID is the author-store key, scoped to its reference project.
export type StudyRecipe = {
  id: string;
  title: string;
  steps: { position: string; tasks: string }[];
  createdAt: number;
  deletedAt?: number;
};
export function validRecipe(r: StudyRecipe, pid: number) {
  const prefix = "recipe:breakdown:" + pid + ":";
  return (
    !!r &&
    typeof r.id === "string" &&
    r.id.startsWith(prefix) &&
    r.id.length > prefix.length &&
    typeof r.title === "string" &&
    Number.isFinite(r.createdAt) &&
    (r.deletedAt === undefined || Number.isFinite(r.deletedAt)) &&
    Array.isArray(r.steps) &&
    r.steps.every(
      (step) =>
        step &&
        typeof step.position === "string" &&
        typeof step.tasks === "string",
    )
  );
}
export function verifyRecipes(rows: StudyRecipe[] | undefined, id: number) {
  if (rows === undefined) return;
  if (
    !Array.isArray(rows) ||
    rows.some((r) => !validRecipe(r, id)) ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw Error("拆书配方记录异常");
}
