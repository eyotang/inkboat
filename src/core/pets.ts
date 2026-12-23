// Character names, timing and proportions from the reference implementation 2.1.3
// src/desktop-pet/{catalog,renderer,state}.ts, AGPL-3.0.
import { petFrames } from "./petFrames.ts";

export const characters = [
  { id: "cat", name: "墨团猫", style: "软萌插画" },
  { id: "fox", name: "纸尾狐", style: "日系灵狐" },
  { id: "girl", name: "书灵少女", style: "日系人物" },
  { id: "dragon", name: "云角小龙", style: "幻想插画" },
  { id: "capybara", name: "团团水豚", style: "黏土手作" },
  { id: "robot", name: "像素笔宝", style: "复古像素" },
  { id: "mushroom", name: "绒绒菇", style: "毛毡手作" },
  { id: "booksmith", name: "小书匠", style: "黏土手办" },
] as const;
export type Character = (typeof characters)[number]["id"];
export const petSizes = [160, 200, 260] as const;
export type PetPreferences = {
  enabled: boolean;
  character: Character;
  size: (typeof petSizes)[number];
  bubbles: boolean;
  reducedMotion: boolean;
};
export const petDefaults: PetPreferences = {
  enabled: false,
  character: "cat",
  size: 200,
  bubbles: true,
  reducedMotion: false,
};
export function readPetPreferences(raw: string | null): PetPreferences {
  if (raw === null) return { ...petDefaults };
  const p: PetPreferences = JSON.parse(raw);
  if (
    !p ||
    !characters.some((c) => c.id === p.character) ||
    !petSizes.includes(p.size) ||
    [p.enabled, p.bubbles, p.reducedMotion].some((v) => typeof v !== "boolean")
  )
    throw Error("桌宠偏好异常");
  return {
    enabled: p.enabled,
    character: p.character,
    size: p.size,
    bubbles: p.bubbles,
    reducedMotion: p.reducedMotion,
  };
}
export type PetMilestones = { dayAndGoals: string; manual: number; ai: number };
export function readMilestones(raw: string | null): PetMilestones | undefined {
  const m = raw && JSON.parse(raw).milestones;
  if (
    !m ||
    typeof m.dayAndGoals !== "string" ||
    !/^\d{4}-\d{2}-\d{2}\/\d{1,5}\/\d{1,5}(?:\/text)?$/.test(m.dayAndGoals) ||
    ![m.manual, m.ai].every((n) => [0, 25, 50, 75, 100].includes(n))
  )
    return;
  return { dayAndGoals: m.dayAndGoals, manual: m.manual, ai: m.ai };
}
export const windowDimensions = (size: PetPreferences["size"]) => ({
  width: size + 64,
  height: size + 100,
});
export const expressions = {
  idle: {
    title: "安静陪伴",
    row: 0,
    frames: [0, 1, 2, 1, 3],
    times: [2200, 110, 140, 100, 900],
  },
  typing: {
    title: "正在码字",
    row: 1,
    frames: [0, 1, 2, 3],
    times: [150, 110, 150, 110],
  },
  thinking: {
    title: "正在处理",
    row: 2,
    frames: [0, 1, 3, 1],
    times: [650, 500, 700, 500],
  },
  celebrate: {
    title: "庆祝",
    row: 3,
    frames: [0, 1, 2, 3, 1, 0],
    times: [200, 170, 600, 180, 200, 700],
  },
  error: {
    title: "需要处理",
    row: 4,
    frames: [0, 1, 2, 3, 1],
    times: [700, 650, 700, 650, 700],
  },
};
export type Expression = keyof typeof expressions;
export type PetNotice = {
  state: Expression;
  message: string;
  target: "" | "current" | "stats" | "records" | "settings";
};
export const idle: PetNotice = { state: "idle", message: "", target: "" };
const ratios = new Map(
  characters.map(({ id }) => {
    const frames = petFrames[id];
    return [
      id,
      Math.min(
        270 / Math.max(...frames.map((f) => f[2])),
        280 / Math.max(...frames.map((f) => f[3])),
      ),
    ];
  }),
);
export function petFrame(
  id: Character,
  state: Expression,
  elapsed: number,
  reduced: boolean,
) {
  const animation = expressions[state];
  const duration = animation.times.reduce((n, t) => n + t, 0);
  let phase = Math.max(0, elapsed) % duration,
    step = 0;
  while (step < animation.times.length - 1 && phase >= animation.times[step]) {
    phase -= animation.times[step++];
  }
  const index = animation.row * 4 + (reduced ? 0 : animation.frames[step]);
  const frame = petFrames[id][index];
  const ratio = ratios.get(id)!;
  const width = frame[2] * ratio,
    height = frame[3] * ratio;
  const lift =
    !reduced && state === "celebrate"
      ? 10 * Math.max(0, Math.sin(elapsed / 330))
      : 0;
  const next = reduced
    ? 0
    : Math.max(
        1,
        Math.min(
          state === "celebrate" ? 33 : Infinity,
          animation.times[step] - phase,
        ),
      );
  return {
    index,
    frame,
    ratio,
    width,
    height,
    x: (320 - width) / 2,
    y: 306 - height - lift,
    next,
  };
}

export function milestone(
  before: number,
  current: number,
  goal: number,
  seen: number,
) {
  if (goal <= 0 || before >= current) return 0;
  return (
    [100, 75, 50, 25].find(
      (percent) =>
        percent > seen &&
        before * 100 < goal * percent &&
        current * 100 >= goal * percent,
    ) ?? 0
  );
}

export function feedback(input: {
  storageError: boolean;
  waiting: boolean;
  typing: boolean;
  running: boolean;
  flash: PetNotice | null;
}): PetNotice {
  if (input.storageError)
    return {
      state: "error",
      message: "当前保存遇到问题，请回到平台处理。",
      target: "current",
    };
  if (input.waiting)
    return {
      state: "thinking",
      message: "模型请求正在等待确认。",
      target: "current",
    };
  if (input.flash?.state === "celebrate" && input.flash.target === "stats")
    return input.flash;
  if (input.typing) return { state: "typing", message: "", target: "" };
  if (input.flash) return input.flash;
  return input.running
    ? { state: "thinking", message: "正在处理写作任务…", target: "records" }
    : idle;
}
