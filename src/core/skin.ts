export const skins = [
  "水墨云烟",
  "竹影清风",
  "千里江山",
  "龙腾墨海",
  "龙战于林",
  "决战都市",
  "落樱拔刀",
  "魔丸",
] as const;
export type Skin = (typeof skins)[number] | "自定义背景";
export const themes = {
  new: {
    warning: "#9a6b2f",
    chartAI: "#a66a2e",
    inputBorder: "#b8b1a7e6",
    danger: {
      surface: "#f7e5e2",
      fill: "#a63f32",
      ink: "#76251e",
      inverse: "#fffdf8",
    },
    info: { ink: "#5f6260", background: "#eceeec" },
    success: { ink: "#4c6a52", background: "#e8efe8" },
    name: "无界通透版",
    paper: "#f2f0ea",
    ink: "#241f1b",
    secondary: "#655e56",
    accent: "#7a3028",
    selection: "#d8c2ae8c",
    surface: "#fbfaf6",
    bar: "#e8e5de",
    divider: "#ddd9d1",
    input: "#fffefa",
    editor: "transparent",
    status: "#fbfaf68c",
    grain: 1,
    filter: "grayscale(100%) contrast(110%)",
    opacity: 0.12,
  },
  yellow: {
    warning: "#9a6a24",
    chartAI: "#5b6d4d",
    inputBorder: "#b9a68ce6",
    danger: {
      surface: "#f4dfd9",
      fill: "#9e3f2f",
      ink: "#71271d",
      inverse: "#fff8e8",
    },
    info: { ink: "#6b6258", background: "#ede7dc" },
    success: { ink: "#526b4c", background: "#e8eddf" },
    name: "古韵信笺版",
    paper: "#e9dfcc",
    ink: "#34271f",
    secondary: "#6b5849",
    accent: "#8b4a2f",
    selection: "#dab9958c",
    surface: "#f7eedc",
    bar: "#ded0b8",
    divider: "#d8c9b3",
    input: "#fff8e8",
    editor: "#fcf2dcf0",
    status: "#f7eedc8c",
    grain: 0.08,
    filter: "sepia(0.6) saturate(0.8) contrast(0.95) brightness(1.05)",
    opacity: 0.15,
  },
  green: {
    warning: "#9b6b2c",
    chartAI: "#a66a2c",
    inputBorder: "#aeb4a6e6",
    danger: {
      surface: "#f3e1dc",
      fill: "#a04435",
      ink: "#72291f",
      inverse: "#f8f6ec",
    },
    info: { ink: "#666b61", background: "#eaebe5" },
    success: { ink: "#4c684b", background: "#e3ebdd" },
    name: "森系护眼版",
    paper: "#e5e6db",
    ink: "#263028",
    secondary: "#59645a",
    accent: "#52634f",
    selection: "#c8ccb099",
    surface: "#f2f1e7",
    bar: "#d8dccf",
    divider: "#d0d4c9",
    input: "#faf8ee",
    editor: "#f7f5e9f0",
    status: "#f2f1e78c",
    grain: 0.04,
    filter: "sepia(0.3) hue-rotate(80deg) saturate(0.5) contrast(0.95)",
    opacity: 0.12,
  },
  dark: {
    warning: "#c0924a",
    chartAI: "#d09a52",
    inputBorder: "#575249e6",
    danger: {
      surface: "#392421",
      fill: "#c35a47",
      ink: "#f0b5aa",
      inverse: "#f8f4ea",
    },
    info: { ink: "#8a8a80", background: "#2d2d29" },
    success: { ink: "#788a6a", background: "#283128" },
    name: "暗夜水墨版",
    paper: "#171714",
    ink: "#ece7dc",
    secondary: "#bcb5a8",
    accent: "#9f472f",
    selection: "#655646a6",
    surface: "#22211d",
    bar: "#2b2924",
    divider: "#38352f",
    input: "#1d1c18",
    editor: "transparent",
    status: "#2b2924d9",
    grain: 0.05,
    filter: "grayscale(100%) brightness(60%) contrast(130%)",
    opacity: 0.2,
  },
};
export type PaletteName = keyof typeof themes;
export type PaperTone = Exclude<PaletteName, "dark">;
export function validInk(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === "" || /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(value))
  );
}
export function validSkin(value: Skin) {
  return value === "自定义背景" || skins.some((name) => value === name);
}
export const previewFilters: Partial<Record<Skin, string>> = {
  竹影清风: "sepia(0.3)",
  千里江山: "hue-rotate(180deg) saturate(0.5)",
  龙腾墨海: "grayscale(1)",
  龙战于林: "grayscale(1)",
};

// App.vue and the route each paint the selected image. One composited
// opacity reproduces both coats while filtering the source only once.
export function skinOpacity(opacity: number) {
  return 1 - (1 - opacity) ** 2;
}

export function mix(background: string, ink: string, weight: number) {
  return (
    "#" +
    [1, 3, 5]
      .map((i) => {
        const a = parseInt(background.slice(i, i + 2), 16);
        const b = parseInt(ink.slice(i, i + 2), 16);
        return Math.round(a * (1 - weight) + b * weight)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}
