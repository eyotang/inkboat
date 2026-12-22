import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";

export const platforms = [
  ["起点中文网", "起点", "#a03725"],
  ["番茄小说", "番茄", "#d57821"],
  ["晋江文学城", "晋江", "#389259"],
  ["七猫小说", "七猫", "#c79e38"],
  ["飞卢小说", "飞卢", "#3976b5"],
  ["长佩文学", "长佩", "#ba608e"],
  ["知乎盐选", "盐选", "#3976b5"],
  ["其他", "其他", "#80786b"],
] as const;
export const audiences = { male: "男频", female: "女频", pub: "出版/全频" };
export const categories = [
  "玄幻脑洞",
  "都市高武",
  "历史古代",
  "仙侠修真",
  "科幻未来",
  "悬疑灵异",
];
export const profileDefaults = () => ({
  platform: "起点中文网",
  perspective: "第三人称",
  audience: "male" as keyof typeof audiences,
  category: "",
  tags: ["系统", "腹黑"],
  intro: "",
  created: 0,
  updated: 0,
});
export type BookProfile = ReturnType<typeof profileDefaults> & {
  voice?:string;
  audienceText?:string;
};
export function validateProfile(profile: BookProfile) {
  if (
    !profile ||
    (profile.voice!==undefined&&typeof profile.voice!=="string")||
    (profile.audienceText!==undefined&&typeof profile.audienceText!=="string")||
    typeof profile.audience !== "string" ||
    !Object.hasOwn(audiences, profile.audience) ||
    ![
      profile.category,
      profile.platform,
      profile.perspective,
      profile.intro,
    ].every((v) => typeof v === "string") ||
    !Array.isArray(profile.tags) ||
    profile.tags.some((tag) => typeof tag !== "string") ||
    ![profile.created, profile.updated].every(
      (t) => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000,
    )
  )
    throw Error("作品信息异常");
}

export function introRequest(
  name: string,
  profile: BookProfile,
  polish: boolean,
  edits: PromptEdits,
) {
  const system = resolvePrompt(edits, "book-intro", "system");
  const task = resolvePrompt(edits, "book-intro", polish ? "polishTask" : "generateTask");
  const info = {
    书名: name || "未命名作品",
    平台: profile.platform,
    叙事人称: profile.perspective || "第三人称",
    读者群: audiences[profile.audience] || "全频读者",
    题材: profile.category,
    标签: profile.tags.length ? profile.tags.join("、") : "无标签",
  };
  const lines = Object.entries(info)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => key + "：" + value);
  const user = [
    "【作品信息】\n" + lines.join("\n"),
    polish && profile.intro.trim() ? "【待润色简介】\n" + profile.intro.trim() : "",
    "【任务】" + task.text,
  ].filter(Boolean).join("\n");
  return {
    input: system.text + "\n\n" + user,
    messages: { system: system.text, user },
    temperature: task.temperature!,
  };
}
