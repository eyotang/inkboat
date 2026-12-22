import { type PaletteName } from "../core/skin";
import { computed, effect, signal } from "nsh";
import type { Feature } from "../core/palette";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";
export function createAppearance(
  { data, edit, ready }: Session,
  desktop: Desktop,
  sound: Services["sound"],
) {
  const prefs = () => data().preferences;
  const message = signal("");
  let scale = -1;
  let theme: string | undefined;
  effect(() => {
    if (!ready()) return;
    if (scale !== prefs().scale) {
      scale = prefs().scale;
      desktop.scale(scale || "system");
    }
    if (theme !== prefs().theme) {
      desktop.scheme(prefs().theme);
      theme = prefs().theme;
    }
  });
  // NSH releases resources on every rerun of their owner. Keep the sound
  // alive across manuscript edits, theme changes and ordinary saves.
  const selectedTone = computed(() => (ready() ? prefs().tone : 0));
  const retry = signal(0);
  effect(() => {
    const next = selectedTone();
    if (!next) return;
    retry();
    let current = true;
    void sound.set(next).catch(() => {
      if (current) message.set("无法加载音效");
    });
    return () => {
      current = false;
      void sound.set(0);
    };
  });
  function selectTone(value: number) {
    const failed = !!message();
    message.set("");
    if (failed && value === selectedTone()) {
      retry.update((v) => v + 1);
      return;
    }
    edit(() => {
      prefs().tone = value;
    });
  }
  return {
    message,
    homeShown: (name: Feature) => !prefs().hiddenHome.includes(name),
    toggleHome: (name: Feature) =>
      edit(() => {
        const hidden = prefs().hiddenHome;
        prefs().hiddenHome = hidden.includes(name)
          ? hidden.filter((v) => v !== name)
          : [...hidden, name];
      }),
    resetHome: () =>
      edit(() => {
        prefs().hiddenHome = [];
      }),
    menus: ["设定", "替换", "历史"],
    shown: (index: number) => !(prefs().hiddenMenus & (1 << index)),
    toggleMenu: (index: number) =>
      edit(() => {
        prefs().hiddenMenus ^= 1 << index;
      }),
    polish: () =>
      edit(() => {
        prefs().quickPolish = !prefs().quickPolish;
      }),
    selectTone,
    toggleSound: () => selectTone(prefs().tone ? 0 : 1),
    theme: (theme: ReturnType<typeof prefs>["theme"]) =>
      edit(() => {
        prefs().theme = theme;
      }),
    selectTheme: (name: PaletteName) =>
      edit(() => {
        prefs().theme = name === "dark" ? "dark" : "light";
        if (name !== "dark") prefs().paperTone = name;
      }),
    countMode: (mode:"all"|"text") =>
      edit(() => {
        prefs().wordCountMode=mode;
        prefs().spaces=false;
      }),
    countSpaces: () =>
      edit(() => {
        prefs().spaces = prefs().wordCountMode==="text" || !prefs().spaces;
        prefs().wordCountMode="all";
      }),
  };
}
