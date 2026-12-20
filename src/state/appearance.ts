import { effect, signal } from "nsh";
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
  const win = desktop.window();
  let previous: ReturnType<typeof win.mode> | undefined;
  let tone = -1,
    scale = -1;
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
    const next = prefs().tone;
    if (next !== tone) {
      tone = next;
      void sound.set(next).catch(() => {
        if (tone === next) {
          tone = -1;
          message.set("无法加载音效");
        }
      });
    }
  });
  function selectTone(value: number) {
    message.set("");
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
    countSpaces: () =>
      edit(() => {
        prefs().spaces = !prefs().spaces;
      }),
    full() {
      previous = win.mode();
      win.set("fullScreen");
    },
    exit() {
      if (previous && win.mode() === "fullScreen") win.set(previous);
      previous = undefined;
    },
  };
}
