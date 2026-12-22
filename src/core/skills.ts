// Skill companions are inert text in the book. Paths are identifiers only:
// nothing stored here is resolved on disk or executed during import.
export type SkillFile = { path: string; content: string };
export const skillAttachmentLimit = 2 * 1024 * 1024;
export function validSkillFiles(value: unknown): value is SkillFile[] {
  if (!Array.isArray(value) || value.length > 20) return false;
  const paths = new Set<string>();
  let remaining = 20 * 1024 * 1024;
  for (const item of value) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).some((k) => k !== "path" && k !== "content")
    )
      return false;
    const { path, content } = item;
    if (
      typeof path !== "string" ||
      path.length > 200 ||
      !/^(references|assets|scripts)\//.test(path) ||
      /[\u0000-\u001f\u007f\\:]/.test(path) ||
      path
        .split("/")
        .some(
          (part) =>
            !part || part !== part.trim() || part === "." || part === "..",
        ) ||
      (path.startsWith("scripts/") && !/\.(?:js|mjs|cjs)$/.test(path)) ||
      typeof content !== "string" ||
      content.includes("\0") ||
      content.length > skillAttachmentLimit
    )
      return false;
    const size = new TextEncoder().encode(content).length;
    if (size > skillAttachmentLimit || size > remaining) return false;
    remaining -= size;
    const id = path.normalize("NFC").toLowerCase();
    if (paths.has(id)) return false;
    paths.add(id);
  }
  return true;
}
export function parseSkillFiles(value: unknown): SkillFile[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20)
    throw Error("技能附件最多 20 个");
  const files = value.map((item) =>
    item && typeof item.path === "string"
      ? { ...item, path: item.path.trim().replaceAll("\\", "/") }
      : item,
  );
  if (!validSkillFiles(files))
    throw Error(
      "技能附件请使用不重复的 references/、assets/ 或 scripts/ 相对路径，每个文件最多 2 MB，合计最多 20 MB，脚本仅支持 JavaScript 文本",
    );
  return files.map(({ path, content }) => ({ path, content }));
}
export type Skill = {
  name: string;
  summary: string;
  body: string;
  enabled: boolean;
  files?: SkillFile[];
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
    typeof s.enabled === "boolean" &&
    (s.files === undefined || validSkillFiles(s.files))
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
