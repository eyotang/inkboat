import type { TypingEffect } from "./library.ts";
import type { themes } from "./skin.ts";

type Kind = Exclude<TypingEffect, "none">;
type Theme = (typeof themes)[keyof typeof themes];
const cheers = [
  "加油",
  "坚持",
  "妙笔",
  "文思",
  "🔥",
  "✨",
  "牛逼",
  "绝绝子",
  "冲鸭",
  "稳住",
  "Excellent",
  "Nice",
  "行云",
  "流水",
  "笔耕",
  "不辍",
  "💪",
  "就是干！",
  "你是最棒的！",
  "迟早成神",
];

// Sample once per keystroke in the same order as useTypingFeedback.
// Resizing the window or drawing an extra frame must not reroll the effect.
export function typingBurst(kind: Kind, theme: Theme, random = Math.random) {
  if (kind === "splash") {
    const drops = Array.from({ length: 4 }, () => {
      const size = random() * 6 + 2;
      const angle = random() * Math.PI * 2,
        speed = random() * 30 + 10;
      return { size, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed };
    });
    return { kind, duration: 600, drops, ink: theme.ink };
  }
  if (kind === "ripple") return { kind, duration: 700 };
  if (kind === "mist") return { kind, duration: 1000 };
  if (kind === "fire") {
    const flames = Array.from({ length: 3 }, () => ({
      width: random() * 12 + 6,
      height: random() * 20 + 10,
      x: (random() - 0.5) * 15,
      y: (random() - 0.5) * 5,
      sway: (random() - 0.5) * 30,
      rise: random() * 60 + 40,
      duration: 600 + random() * 300,
    }));
    return {
      kind,
      duration: Math.max(...flames.map((f) => f.duration)),
      flames,
    };
  }
  const colors = [
    theme.warning,
    theme.danger.fill,
    theme.accent,
    theme.chartAI,
  ];
  return {
    kind,
    duration: 1000,
    text: cheers[Math.floor(random() * cheers.length)],
    color: colors[Math.floor(random() * colors.length)],
    size: random() * 8 + 12,
    side: (random() - 0.5) * 40,
  };
}
export type TypingBurst = ReturnType<typeof typingBurst>;
