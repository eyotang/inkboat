export const roles = ["主角", "配角", "反派", "路人"];
export const descriptions = {
  appearance: "外貌",
  personality: "性格",
  background: "背景",
  voice: "说话风格",
  ability: "能力",
};
export type Profile = Partial<Record<keyof typeof descriptions, string>> & {
  aliases?: string[];
  role?: number;
};
export function validProfile(p: Profile) {
  return (
    !!p &&
    typeof p === "object" &&
    !Array.isArray(p) &&
    (p.role === undefined ||
      (Number.isInteger(p.role) && p.role >= 0 && p.role < roles.length)) &&
    (p.aliases === undefined ||
      (Array.isArray(p.aliases) &&
        p.aliases.every((x) => typeof x === "string"))) &&
    Object.keys(descriptions).every((k) => {
      const v = p[k as keyof typeof descriptions];
      return v === undefined || typeof v === "string";
    })
  );
}
export function describe(p?: Profile) {
  if (!p) return "";
  return [
    p.role === undefined ? "" : roles[p.role],
    p.aliases?.join("、"),
    ...Object.entries(descriptions).map(([k, label]) => {
      const value = p[k as keyof typeof descriptions];
      return value ? label + " · " + value : "";
    }),
  ]
    .filter(Boolean)
    .join("\n");
}
