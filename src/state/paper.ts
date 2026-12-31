import type { TypingEffect } from "../core/library";
import type { Baseline } from "../core/typewriter";
import { signal, cleanup } from "nsh";
import { localCover } from "../core/catalog";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import { createWritingPosition } from "./writingPosition";
import type { Navigation } from "./navigation";
export function createPaper(session: Session, disk: Desktop, navigation: Navigation, wallpaper: () => string) {
  const { data, ready, edit, c } = session;
  const positions = createWritingPosition(session, disk);
  const scrollY = signal(0);
  const prefs = () => data().preferences;
  const message = signal("");
  const glow = signal<{ x: number; y: number; height: number } | null>(null);
  let timer: number | undefined;
  cleanup(() => clearTimeout(timer));
  function pulse(x: number, y: number, height: number) {
    if (!prefs().pulse || height <= 0) return;
    clearTimeout(timer);
    glow.set({ x, y, height });
    timer = setTimeout(() => glow.set(null), 240);
  }
  let picking = false;
  async function choose() {
    if (!ready() || picking) return;
    picking = true;
    const current = prefs();
    try {
      const file = (await disk.pick())?.file;
      if (!file) return;
      const url = localCover(new Uint8Array(await file.arrayBuffer()));
      if (!ready() || prefs() !== current) return;
      edit(() => {
        current.paper = url;
      });
      message.set("背景图片已嵌入全库");
    } catch {
      message.set("图片无效，请选 2 MB 以内的 PNG 或 JPEG");
    } finally {
      picking = false;
    }
  }
  let position:
    | { chapter: ReturnType<typeof c>; body: string; start: number }
    | undefined;
  return {
    position: positions,
    scrollY,
    // Only normal shelf launches follow this switch. Search, workflow and
    // other deliberate jumps keep their explicitly chosen destination.
    open(index = data().index) {
      const target = data().books[index];
      if (!ready() || !target || (target !== session.b() && !session.canChangeBook())) return;
      const first = !positions.enabled() && !target.workflow && !target.prosePlan;
      if (index !== data().index || (first && target.index !== 0))
        edit(() => {
          data().index = index;
          if (first) target.index = 0;
        });
      navigation.enter();
    },
    message,
    glow,
    pulse,
    choose,
    mark(start: number) {
      position = { chapter: c(), body: c().body, start };
    },
    setTypingEffect(value: TypingEffect) {
      if (prefs().typingEffect === value) return;
      edit(() => {prefs().typingEffect = value;});
    },
    setBaseline(value: Baseline) {
      edit(() => {prefs().typewriter = value;});
    },
    bookmark() {
      if (
        !position ||
        position.chapter !== c() ||
        position.body !== c().body ||
        position.start < 0 ||
        position.start > c().body.length
      ) {
        message.set("请先在本章定位光标");
        return;
      }
      const start = position.start;
      edit(() => {
        c().bookmark = start;
      });
      message.set("已记住本章位置");
    },
    clear: () =>
      edit(() => {
        prefs().paper = "";
        if (!wallpaper() && prefs().skin === "自定义背景") prefs().skin = "水墨云烟";
      }),
    setRulerStyle(style: "none" | "solid" | "dashed") {
      edit(() => {
        prefs().rulerStyle = style;
        prefs().grid = style !== "none";
      });
    },
    toggle: (key: "grid" | "pulse" | "focusMode") =>
      edit(() => {
        prefs()[key] = !prefs()[key];
        if (key === "grid") prefs().rulerStyle = prefs().grid ? "solid" : "none";
      }),
    scale: (v: number) =>
      edit(() => {
        prefs().scale = v;
      }),
  };
}
