import { signal, cleanup } from "nsh";
import { localCover } from "../core/catalog";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
export function createPaper({ data, ready, edit, c }: Session, disk: Desktop) {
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
    message,
    glow,
    pulse,
    choose,
    mark(start: number) {
      position = { chapter: c(), body: c().body, start };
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
      }),
    toggle: (key: "grid" | "pulse") =>
      edit(() => {
        prefs()[key] = !prefs()[key];
      }),
    scale: (v: number) =>
      edit(() => {
        prefs().scale = v;
      }),
  };
}
