import { skillStamp, validSkillPath } from "./skillTools.ts";
import type { Skill } from "./skills.ts";

export const scriptFields = {
  skill: { type: "string", minLength: 1, maxLength: 60 },
  script: { type: "string", minLength: 1, maxLength: 200 },
  args: {
    type: "array",
    maxItems: 32,
    items: { type: "string", maxLength: 4096 },
  },
  reason: { type: "string", maxLength: 1000 },
};

type Args = Record<string, unknown>;
export function scriptRequest(data: Args) {
  const { skill, script, args = [], reason = "" } = data;
  if (
    Object.keys(data).some((key) => !Object.hasOwn(scriptFields, key)) ||
    typeof skill !== "string" ||
    !skill.trim() ||
    skill.length > 60 ||
    !validSkillPath(script) ||
    script !== script.trim() ||
    typeof reason !== "string" ||
    reason.length > 1000 ||
    reason.includes("\0") ||
    !Array.isArray(args) ||
    args.length > 32 ||
    args.some(
      (s) =>
        typeof s !== "string" ||
        s.includes("\0") ||
        s.length > 4096 ||
        new TextEncoder().encode(s).length > 4096,
    )
  )
    throw Error("技能脚本或参数无效");
  const path = script.startsWith("scripts/") ? script : "scripts/" + script;
  if (path.length > 200 || !/^scripts\/[^/]+\.(?:mjs|js|cjs)$/.test(path))
    throw Error("只支持技能 scripts 目录下的 JavaScript 文件");
  return { skill, path, args: args as string[], reason };
}
export function scriptPreview(selected: Skill | null, data: Args) {
  const req = scriptRequest(data);
  if (!selected?.enabled || selected.name !== req.skill)
    throw Error("请先在本轮选中请求的技能");
  const file = selected.files?.find((f) => f.path === req.path);
  if (!file?.content.trim()) throw Error("技能没有此脚本，请核对文件名");
  return { ...req, source: file.content, stamp: skillStamp(selected) };
}
export type ScriptReview = ReturnType<typeof scriptPreview>;
export function scriptReceipt(review: ScriptReview, raw: string) {
  const { stdout, stderr, exitCode, truncated } = JSON.parse(raw);
  if (
    typeof stdout !== "string" ||
    typeof stderr !== "string" ||
    typeof truncated !== "boolean" ||
    exitCode !== 0 ||
    [stdout, stderr].some((s) => new TextEncoder().encode(s).length > 65536)
  )
    throw Error("脚本没有返回有效结果");
  return JSON.stringify({
    skill: review.skill,
    script: review.path,
    exitCode,
    stdout,
    stderr,
    truncated,
  });
}
