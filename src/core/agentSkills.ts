import {
  validSkill,
  validSkillFiles,
  type SkillFile,
  type Skill,
} from "./skills.ts";

// Adapt the three the reference implementation 2.1.3 agent-pi/skills instruction sets to
// the local tool catalog. Built-ins never execute filesystem scripts.
const methods = [
  {
    name: "建书策划",
    command: "book-creation",
    summary: "根据已有构思讨论方向、书名、简介与总纲。",
    body: [
      "先看作者给出的定位、已有设定和委托范围。完整流程按作者的方法走，只补真正缺少的环节。若只要起名、改简介或讨论一个点，只交付该部分。",
      "方向模糊时先给出有差异的两到四个方案，交代主角、处境、核心冲突与取舍。每次只问一个影响创作方向的问题，有 ask_author 时使用该工具。作者已给定的信息不要重复询问。",
      "完整策划时先确认目标读者、类型和主角，再确认叙事人称与口吻。给口吻选项时各附一句示例。需要榜单时先用 list_rankings 查询目录，再用 read_rankings 读快照。需要联网时经作者同意再用 refresh_rankings。只用已取得的榜单资料，不捏造来源、日期和热度。",
      "方向确定后依次整理书名、简介、主要人物、核心钩子、分卷总纲和章纲。章纲写事件、冲突、结果和停笔处。未定信息留空，尚未要求正文时停在规划阶段。把方案交给作者审阅，不能宣称已建书。",
    ].join("\n"),
  },
  {
    name: "小说写作",
    command: "novel-writing",
    summary: "按授权范围改写或续写，保留原有事实和伏笔。",
    body: "改稿只改作者指定的原文和范围。保留原有事实、人物所知和未揭晓的线索。作者允许增写时按其原话执行。只审稿时给出依据和建议。交付改稿时，若提供本书工具，先用 read_chapter 的 revision 用途读取目标，再用 write_prose 提交改稿候选，由作者决定是否采用。",
  },
  {
    name: "创建技能",
    command: "create-skill",
    summary: "把已确定的写法整理为本书可复用的技能候选。",
    body: [
      "只在作者要求整理或保存写法时创建技能。先明确要做的事、何时使用以及何时不用。已有说明原样尊重，确有关键缺口时用 ask_author 问一个问题。",
      "名称在 60 字以内，不含空格和斜线。用一句话说明适用与不适用情形。正文写执行步骤、约束、自查和一到两个范例，去掉具体作品的人名与情节。优先写文字指令。参考资料可放 references/，技能文件只作为文本保存。",
      "如有本书工具，使用 save_draft，kind 选 skill，给出 name、description、instructions 三项。修改作者技能前用 read 读取 SKILL.md，提交时用 replaceId 填原技能名。否则直接给出这三部分的文字。只有作者明确采用后才会保存。",
    ].join("\n"),
  },
];
export const builtInSkills = methods.map((item) => ({
  ...item,
  enabled: true,
}));
export function matchesSkill(item: Skill, query: string) {
  const part = query
    .slice(1)
    .split(/\s/)[0]
    .replace(/^skill:/i, "")
    .toLowerCase();
  const command = builtInSkills.find((b) => b.name === item.name)?.command;
  return (
    item.enabled &&
    [item.name, command].some((s) => s?.toLowerCase().includes(part))
  );
}

export type SkillProposal = {
  name: string;
  description: string;
  declined?: boolean;
  files?: SkillFile[];
  replace?: { name: string; base: string };
};
export function validProposal(value: unknown): value is SkillProposal {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const s = value as SkillProposal;
  return (
    typeof s.name === "string" &&
    !!s.name.trim() &&
    !/[\s/\\]/.test(s.name) &&
    s.name.length <= 60 &&
    typeof s.description === "string" &&
    !!s.description.trim() &&
    s.description.length <= 300 &&
    (s.files === undefined || validSkillFiles(s.files)) &&
    (s.replace === undefined ||
      (!!s.replace &&
        typeof s.replace.name === "string" &&
        !!s.replace.name.trim() &&
        s.replace.name.length <= 60 &&
        typeof s.replace.base === "string" &&
        /^[a-f0-9]{64}$/.test(s.replace.base))) &&
    (s.declined === undefined || typeof s.declined === "boolean")
  );
}
export function proposedSkill(
  name: unknown,
  description: unknown,
  instructions: unknown,
): Skill {
  if (
    !validProposal({ name, description }) ||
    typeof name !== "string" ||
    typeof description !== "string" ||
    typeof instructions !== "string" ||
    instructions.length > 200000
  )
    throw Error("请核对技能名称、说明和正文");
  const item = {
    name,
    summary: description.trim(),
    body: instructions.trim(),
    enabled: true,
  };
  if (!validSkill(item)) throw Error("请填写技能正文");
  return item;
}
