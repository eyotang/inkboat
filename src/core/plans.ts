import { parseOutline } from "./writing.ts";
export const steps = [
  "创作方向与灵感",
  "发布与读者",
  "书名和章纲",
  "故事设定",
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
    details?: string;
    resultBookId?: number;
  };
export function validatePlans(rows: Plan[]) {
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !row ||
        Object.keys(extras).some((k) => {
          const v = row[k as keyof typeof extras];
          return v !== undefined && typeof v !== "string";
        }) ||
        (row.details !== undefined && typeof row.details !== "string") ||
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
  if (!p.direction.trim() || !p.idea.trim()) return "请填写方向和灵感";
  if (p.step > 0 && (!p.platform.trim() || !p.reader.trim() || !p.genre.trim()))
    return "请填写平台、读者和类型";
  if (p.step > 1)
    try {
      parseOutline(p.outline);
    } catch {
      return "首行书名，其后每行一个章题";
    }
  if (p.step === 3 && !p.settings.trim()) return "请填写故事设定";
  return "";
}
export function planInput(p: Plan) {
  return [
    "方向 " + p.direction,
    "灵感 " + p.idea,
    "平台 " + p.platform,
    "读者 " + p.reader,
    "类型 " + p.genre,
    ...Object.entries(extras).flatMap(([key, label]) => {
      const v = p[key as keyof typeof extras]?.trim();
      return v ? [label + " " + v] : [];
    }),
    ...(p.step === 3 ? ["大纲 " + p.outline] : []),
  ].join("\n");
}

export function detailInput(p: Plan) {
  return [
    "请按章题逐章写细纲，每章写出人物目标、冲突与转折。",
    planInput(p),
    "故事设定 " + p.settings,
  ].join("\n");
}
