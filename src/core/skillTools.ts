import { parseSkillFiles, type Skill } from "./skills.ts";
import { proposedSkill, type SkillProposal } from "./agentSkills.ts";

type Args = Record<string, unknown>;
export const skillFields = {
  name: { type: "string", minLength: 1, maxLength: 60 },
  description: { type: "string", minLength: 1, maxLength: 300 },
  instructions: { type: "string", minLength: 1, maxLength: 200000 },
  replaceId: { type: "string", minLength: 1, maxLength: 60 },
  files: {
    type: "array",
    maxItems: 20,
    items: {
      type: "object",
      required: ["path", "content"],
      additionalProperties: false,
      properties: {
        path: { type: "string", maxLength: 200 },
        content: { type: "string", maxLength: 2097152 },
      },
    },
  },
};
export function parseSkillProposal(args: Args) {
  if (Object.keys(args).some((k) => !Object.hasOwn(skillFields, k)))
    throw Error("技能候选含其他工具的参数");
  const { name, description, instructions, replaceId } = args;
  if (
    replaceId !== undefined &&
    (typeof replaceId !== "string" ||
      !replaceId.trim() ||
      replaceId.length > 60)
  )
    throw Error("需要要替换的技能名称");
  const result = proposedSkill(name, description, instructions);
  const files = parseSkillFiles(args.files);
  return {
    ...result,
    ...(args.files === undefined ? {} : { files }),
    replaceId,
  };
}
export function validSkillPath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.length <= 272 &&
    !/[\\:\0-\x1f]/.test(path) &&
    path.split("/").every((p) => !!p && p !== "." && p !== "..")
  );
}
// Skill paths refer only to reviewed in-memory attachments. No path is ever
// resolved against the filesystem, and scripts cannot run through this tool.
export function readSkill(item: Skill | null | undefined, path: unknown) {
  if (!item?.enabled || !validSkillPath(path)) throw Error("请先选中技能");
  const relative = path.startsWith(item.name + "/")
    ? path.slice(item.name.length + 1)
    : path;
  const content =
    relative === "SKILL.md"
      ? item.body
      : item.files?.find((f) => f.path === relative)?.content;
  if (content === undefined || content.length > 60000)
    throw Error("文件不存在或超过单次预览上限");
  return JSON.stringify({ skill: item.name, path: relative, content });
}
export function skillStamp(item: Skill) {
  return JSON.stringify([
    item.name,
    item.summary,
    item.body,
    item.enabled,
    item.files ?? [],
  ]);
}
export function skillProposal(
  args: Args,
  skills: Skill[],
  reads: { call: { name: string }; result: string }[],
  hash: (s: string) => string,
) {
  const item = parseSkillProposal(args);
  const proposal: SkillProposal = {
    name: item.name,
    description: item.summary,
    ...(item.files ? { files: item.files } : {}),
  };
  if (item.replaceId) {
    const old = skills.find((s) => s.name === item.replaceId);
    if (
      !old ||
      !reads.some(
        (s) =>
          s.call.name === "read" && s.result === readSkill(old, "SKILL.md"),
      )
    )
      throw Error("修改技能前请选择本书已安装的作者技能，并读取原文件");
    proposal.replace = { name: old.name, base: hash(skillStamp(old)) };
  }
  return { proposal, body: item.body };
}
