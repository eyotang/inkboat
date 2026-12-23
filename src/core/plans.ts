import { resolvePrompt } from "./prompts/resolve.ts";
import type { BookProfile } from "./bookProfile.ts";
import { parseOutline } from "./writing.ts";
import { readWorkflowSettings } from "./workflowSettings.ts";
export const steps = [
  "创作方向与灵感",
  "写作参数",
  "生成大纲",
  "生成设定",
] as const;
export const plan = () => ({
  step: 0,
  direction: "",
  idea: "",
  platform: "",
  reader: "",
  genre: "",
  model: "",
  outline: "",
  settings: "",
  created: false,
});
export const extras = {
  title: "预定书名",
  tags: "作品标签",
  targetWords: "目标字数",
  chapterTargetWords: "每章字数",
  protagonist: "主角",
  storyPerspective: "故事视角",
  sellingPoint: "核心卖点",
};
export type Plan = ReturnType<typeof plan> &
  Partial<Record<keyof typeof extras, string>> & {
    coreSetting?: string;
    characters?: string;
    storylines?: string;
    updatedAt?: number;
    issue?: "已停止" | "需要处理";
    settingsStale?: boolean;
    details?: string;
    intro?: string;
    resultBookId?: number;
    outlinePosition?: [number, number];
  };
export const settingTabs = {
  settings: "世界背景",
  coreSetting: "核心设定",
  characters: "角色卡",
  storylines: "故事线",
} as const;
export type SettingField = keyof typeof settingTabs;
export const settingKeys = Object.keys(settingTabs) as SettingField[];
export function storySettings(p: Plan) {
  return settingKeys
    .flatMap((key) => {
      const text = p[key];
      return text?.trim()
        ? [key === "settings" ? text : "【" + settingTabs[key] + "】\n" + text]
        : [];
    })
    .join("\n\n");
}
// Only split a complete, unambiguous response. A legacy free-form answer
// remains a single editable block, even if it contains a section heading.
export function fillSettings(p: Plan, text: string) {
  const structured = readWorkflowSettings(text);
  if (structured) {
    Object.assign(p, structured);
    return;
  }
  const headings = [
    ...text.matchAll(/^【(世界背景|核心设定|角色卡|故事线)】[ \t]*\r?$/gm),
  ];
  if (
    headings.length !== settingKeys.length ||
    headings[0].index !== 0 ||
    headings.some((entry, i) => entry[1] !== settingTabs[settingKeys[i]])
  ) {
    p.settings = text;
    return;
  }
  const parts = headings.map((entry, i) =>
    text
      .slice((entry.index ?? 0) + entry[0].length, headings[i + 1]?.index)
      .trim(),
  );
  if (parts.some((part) => !part)) {
    p.settings = text;
    return;
  }
  settingKeys.forEach((key, i) => {
    p[key] = parts[i];
  });
}

export function revisionInput(
  p: Plan,
  setting?: SettingField,
  instruction?: string,
) {
  const parts = [planInput(p)];
  if (setting) {
    const current = storySettings(p);
    if (current) parts.push("已有设定\n" + current);
    parts.push(
      "本次只返回【" +
        settingTabs[setting] +
        "】的完整内容，保留其他部分，不输出解释。",
      {
        settings: "每张卡片首行写「世界背景：标题」，另起一行写内容。",
        coreSetting:
          "每个体系的首行写「核心设定：名称」，依次写力量体系、能力体系、世界机制、资源体系，说明另起一行。",
        characters:
          "每人首行写「角色姓名：姓名」，另起各行分别写「别名：」「性别：」「身份：」「背景：」「关键词：」「动机：」，多个别名用顿号分隔。",
        storylines:
          "每条线首行写「故事线：名称」，另起一行写概述，末行写「关键事件：内容」。主线排在第一位。",
      }[setting],
    );
  } else if (p.step === 3 && !storySettings(p)) {
    parts.push(
      wizard("settingTask"),
      "四个字段依次对应【世界背景】【核心设定】【角色卡】【故事线】。只输出一个完整 JSON 对象，不要附加说明或代码围栏。",
      wizard("settingShape"),
    );
  }
  if (instruction) {
    if (p.step === 2) parts.push("当前大纲\n" + p.outline);
    parts.push("调整要求 " + instruction.trim() + "\n请返回调整后的完整版本。");
  }
  return parts.join("\n");
}
// Once the author rewrites the focus, subsequent inspiration changes must
// leave that independent wording intact.
export function updateIdea(p: Plan, text: string) {
  const focus = p.sellingPoint?.trim();
  if (!focus || focus === p.idea.trim()) p.sellingPoint = text.trim();
  p.idea = text;
}

// The reference implementation 2.1.3, src/config/workflow-resources.ts. These defaults are
// only used on creation. Empty strings in imported drafts stay empty.
export const planChoices = {
  platform: [
    "起点中文网",
    "番茄小说",
    "七猫免费",
    "晋江文学城",
    "纵横中文网",
    "飞卢小说",
  ],
  reader: ["男频读者", "女频读者", "全频读者"],
  genre: [
    "玄幻",
    "仙侠",
    "都市",
    "历史",
    "科幻",
    "悬疑",
    "游戏",
    "体育",
    "军事",
    "奇幻",
    "武侠",
    "现实",
    "古言",
    "现言",
    "幻言",
    "衍生同人",
  ],
  tags: [
    "升级流",
    "无敌流",
    "系统",
    "重生",
    "穿越",
    "苟系",
    "争霸",
    "种田",
    "克系",
    "规则怪谈",
    "无限流",
    "悬疑破案",
    "甜宠",
    "虐恋",
    "宫斗",
    "群像",
  ],
  targetWords: ["30万字", "50万字", "100万字", "150万字", "200万字以上"],
  chapterTargetWords: ["2000字", "3000字", "4000字", "6000字"],
  protagonist: ["男主", "女主", "双主角"],
  storyPerspective: ["第三人称", "第一人称"],
};
export function newPlan(model: string): Plan {
  return {
    ...plan(),
    model,
    platform: "番茄小说",
    reader: "男频读者",
    genre: "玄幻",
    targetWords: "100万字",
    chapterTargetWords: "3000字",
    protagonist: "男主",
    storyPerspective: "第三人称",
  };
}
export function missingDirection(p: Plan) {
  if (!p.platform.trim()) return "请选择发布平台";
  if (!p.reader.trim()) return "请选择目标读者";
  if (!p.genre.trim()) return "请选择小说类型";
  return "";
}
export function validatePlans(rows: Plan[]) {
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !row ||
        settingKeys.some(
          (k) => row[k] !== undefined && typeof row[k] !== "string",
        ) ||
        (row.updatedAt !== undefined &&
          (!Number.isSafeInteger(row.updatedAt) ||
            row.updatedAt < 0 ||
            row.updatedAt > 8640000000000000)) ||
        (row.issue !== undefined &&
          !["已停止", "需要处理"].includes(row.issue)) ||
        (row.settingsStale !== undefined &&
          typeof row.settingsStale !== "boolean") ||
        Object.keys(extras).some((k) => {
          const v = row[k as keyof typeof extras];
          return v !== undefined && typeof v !== "string";
        }) ||
        (row.intro !== undefined && typeof row.intro !== "string") ||
        (row.details !== undefined && typeof row.details !== "string") ||
        (row.outlinePosition !== undefined &&
          (!Array.isArray(row.outlinePosition) ||
            row.outlinePosition.length !== 2 ||
            row.outlinePosition.some(
              (n) => !Number.isSafeInteger(n) || n < 0,
            ))) ||
        (row.resultBookId !== undefined &&
          (!row.created ||
            !Number.isSafeInteger(row.resultBookId) ||
            row.resultBookId < 1)) ||
        !Number.isInteger(row.step) ||
        !steps[row.step] ||
        Object.entries(plan()).some(
          ([k, v]) => typeof row[k as keyof Plan] !== typeof v,
        ),
    )
  )
    throw Error("工作流草稿异常");
}
export function checkStep(p: Plan) {
  if (!p.idea.trim()) return "请填写方向和灵感";
  const required = missingDirection(p);
  if (required) return required;
  if (p.step > 1)
    try {
      parseOutline(p.outline);
    } catch (error) {
      return error instanceof Error ? error.message : "请检查大纲格式";
    }
  if (p.step === 3 && !storySettings(p)) return "请填写故事设定";
  return "";
}
const wizard = (key: string) =>
  resolvePrompt(undefined, "workflow-wizard", key).text;
export const volumeInstruction =
  "按目标总字数与每章字数规划各卷章数。每卷填写正整数 chapterCount，后续卷可以暂不展开逐章章纲。";
export function planMaterials(p: Plan) {
  return [
    ...(p.direction.trim() ? ["方向 " + p.direction] : []),
    "灵感 " + p.idea,
    "平台 " + p.platform,
    "读者 " + p.reader,
    "类型 " + p.genre,
    ...(p.intro?.trim() ? ["作品简介 " + p.intro.trim()] : []),
    ...Object.entries(extras).flatMap(([key, label]) => {
      const v = p[key as keyof typeof extras]?.trim();
      return v ? [label + " " + v] : [];
    }),
    ...(p.step === 3 ? ["大纲 " + p.outline] : []),
  ].join("\n");
}
export function planInput(p: Plan) {
  return [
    planMaterials(p),
    ...(p.step === 2
      ? [
          wizard("outlineTask"),
          volumeInstruction,
          "只输出一个完整 JSON 对象，不要附加说明或代码围栏。结构如下：",
          wizard("outlineShape"),
        ]
      : []),
  ].join("\n");
}

const requests = {
  generate: "按当前创作定位生成故事灵感，给出人物、冲突与独特的开场。",
  expand: "把下面的一句想法扩展成完整的故事灵感，写清动机和转折。",
  optimize: "优化已有灵感，保留原意，强化冲突、因果与悬念。",
  random: "在指定类型中随机选择一个新颖的切入点，构思一则全新故事。",
};
export type IdeaAction = keyof typeof requests;
export function ideaMaterials(p: Plan, action: IdeaAction) {
  // Only the direction bar and the visible idea editor participate.
  return [
    "平台 " + p.platform,
    "读者 " + p.reader,
    "类型 " + p.genre,
    ...(p.tags?.trim() ? ["风格标签 " + p.tags] : []),
    ...(p.direction.trim() ? ["方向 " + p.direction] : []),
    ...(action !== "random" && p.idea.trim() ? ["灵感 " + p.idea] : []),
  ].join("\n");
}
export function ideaInput(p: Plan, action: IdeaAction) {
  return [
    requests[action],
    "只返回灵感正文，限 1000 字符。",
    ideaMaterials(p, action),
  ].join("\n");
}

export function detailInput(p: Plan) {
  return [
    "请按大纲原顺序逐章写细纲。每行「完整原章题｜人物目标、冲突与转折」，不写书名、卷名或额外解释。",
    planInput(p),
    "故事设定 " + storySettings(p),
  ].join("\n");
}

export function planProfile(row: Plan, now: number): BookProfile {
  return {
    platform: row.platform.trim(),
    category: row.genre.trim(),
    perspective: row.storyPerspective?.includes("第一")
      ? "第一人称"
      : "第三人称",
    audience: row.reader.includes("女")
      ? "female"
      : row.reader.includes("男")
        ? "male"
        : "pub",
    tags: Array.from(
      new Set(
        [row.genre.trim(), ...(row.tags ?? "").split(/[、,，\s]+/)].filter(
          Boolean,
        ),
      ),
    ),
    intro: row.intro?.trim() ?? "",
    created: now,
    updated: now,
  };
}
