import type { IconName } from "./Glyph";
export const icons = {
  首页: "home",
  我的作品: "books",
  "Agent 写作": "agent",
  工作流建书: "diagram",
  工作流历史: "clock",
  码字统计: "line",
  听书: "audio",
  榜单风向: "trend",
  灵感素材: "bulb",
  参考与素材: "layers",
  提示词管理: "prompt",
  模型管理: "model",
  备份与恢复: "save",
  微信机器人: "bot",
  问题反馈: "message",
  检查更新: "sync",
  设置: "gear",
  书籍检索: "search",
  竞品拆书: "study",
  封面制作: "image",
  灵感速记: "note",
} as const satisfies Record<string, IconName>;
export const shortLabels: Partial<Record<keyof typeof icons, string>> = {
  "Agent 写作": "Agent写作",
  提示词管理: "提示词",
  问题反馈: "反馈",
};
