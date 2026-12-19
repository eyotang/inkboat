export type Skill = {
  name: string;
  summary: string;
  body: string;
  enabled: boolean;
};
export function validSkill(s: Skill) {
  return (
    !!s &&
    typeof s.name === "string" &&
    !!s.name &&
    !/[\s/]/.test(s.name) &&
    typeof s.summary === "string" &&
    typeof s.body === "string" &&
    !!s.body.trim() &&
    typeof s.enabled === "boolean"
  );
}
export function validateSkills(items: Skill[]) {
  if (
    !Array.isArray(items) ||
    !items.every(validSkill) ||
    new Set(items.map((s) => s.name)).size !== items.length
  )
    throw Error("技能资料异常或名称重复");
}
