import { cleanup, effect, signal } from "nsh";
import { segment, rates, voices } from "../core/reading";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import type { Navigation } from "./navigation";
export function createReading(
  { c, data, ready, edit }: Session,
  disk: Desktop,
  nav: Navigation,
) {
  const prefs = () => data().preferences;
  const message = signal(""),
    playing = signal(false),
    position = signal(0);
  let current: ReturnType<Desktop["speak"]> | undefined;
  let generation = 0;
  let owner: ReturnType<typeof c> | undefined,
    source = "";
  function stop() {
    generation++;
    try {
      current?.stop();
    } catch {}
    current = undefined;
    playing.set(false);
    owner = undefined;
    source = "";
  }
  function pause() {
    if (!playing()) return;
    const offset = position(),
      valid = c() === owner && source === c().body;
    stop();
    if (valid)
      edit(() => {
        c().listen = offset;
      });
    message.set("已暂停，继续时从本段开始");
  }
  cleanup(stop);
  effect(() => {
    if (
      playing() &&
      (!ready() ||
        nav.shelf() ||
        !nav.panel() ||
        c() !== owner ||
        c().body !== source)
    ) {
      stop();
      message.set("切换页面或正文变化，朗读已停止");
    }
  });
  async function play(resume: boolean) {
    if (playing() || !ready() || !nav.panel()) return;
    if (!c().body.trim()) {
      message.set("本章暂无正文");
      return;
    }
    const token = ++generation;
    owner = c();
    source = owner.body;
    const { rate, voice } = prefs();
    position.set(resume && owner.listen < source.length ? owner.listen : 0);
    playing.set(true);
    message.set("");
    try {
      while (position() < source.length) {
        const part = segment(source, position());
        if (part.value.trim()) {
          current = disk.speak(part.value, voice, rate);
          const ok = await current.done;
          if (token !== generation) return;
          current = undefined;
          if (!ok) throw Error();
        }
        position.set(part.end);
      }
      if (token === generation && c() === owner && source === c().body) {
        stop();
        edit(() => {
          c().listen = 0;
        });
        message.set("本章朗读完毕");
      }
    } catch {
      if (token !== generation) return;
      stop();
      message.set("朗读失败，请检查本机是否已安装所选语音");
    }
  }
  return {
    message,
    playing,
    position,
    play,
    pause,
    voice: (v: string) => {
      if (!voices.includes(v)) return;
      pause();
      edit(() => {
        prefs().voice = v;
      });
    },
    rate: (r: number) => {
      if (!rates.includes(r)) return;
      pause();
      edit(() => {
        prefs().rate = r;
      });
    },
  };
}
