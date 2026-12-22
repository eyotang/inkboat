import { signal, computed, effect, cleanup, untracked, keymap } from "nsh";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { Services } from "./ports";

const messages = [
  "集中注意力！！！",
  "别发呆，动起来！",
  "你的灵感正在流失...",
  "想不想完本了？",
  "天道酬勤！",
  "系统已接管，立即写作！",
  "再不写，这就是结局。",
];

export function createChallenge(
  { data, edit, c, ready, failed }: Session,
  nav: Navigation,
  audio: Services["sound"]["challenge"],
) {
  const duration = () => data().preferences.challenge;
  const remaining = signal(-1);
  const message = signal<string | null>(null);
  const exploded = computed(() => remaining() === 0);
  const warning = computed(() => remaining() > 0);
  let limit = 0;
  let timer: number | undefined;
  function stop() {
    clearTimeout(timer);
    timer = undefined;
    remaining.set(-1);
    message.set(null);
  }
  function typeMessage() {
    const text = messages[Math.floor(Math.random() * messages.length)];
    function show(length: number) {
      message.set(text.slice(0, length));
      if (length < text.length) timer = setTimeout(() => show(length + 1), 150);
    }
    show(0);
  }
  function tick(n: number) {
    remaining.set(n);
    if (n) {
      audio?.play("beep");
      timer = setTimeout(() => tick(n - 1), 1000);
    } else {
      audio?.play("blast");
      timer = setTimeout(typeMessage, 800);
    }
  }
  function input() {
    if (!limit) return;
    if (exploded()) audio?.play("recover");
    stop();
    timer = setTimeout(() => tick(3), limit * 1000);
  }
  // A registered command wins over bubbling native key events. Keep its
  // ordinary action, including any check for an unfinished composition.
  function bindings(commands: Record<string, () => unknown>) {
    return Object.fromEntries(
      Object.entries(commands).map(([key, run]) => [
        key,
        () => {
          input();
          run();
        },
      ]),
    );
  }
  function mount(blocked: () => boolean) {
    // A library save or a change in the word count is not user activity.
    // Only changes in the active chapter, mode or duration restart the timer.
    const seconds = computed(() =>
      ready() &&
      !failed() &&
      !nav.shelf() &&
      !nav.panel() &&
      !nav.settingsOpen() &&
      !blocked()
        ? duration()
        : 0,
    );
    const chapter = computed(() => (seconds() ? c() : undefined));
    effect(() => {
      const next = seconds();
      chapter();
      untracked(() => {
        if (!next) {
          stop();
          limit = 0;
          return;
        }
        limit = next;
        input();
      });
    });
    const active = computed(() => seconds() > 0);
    effect(() => {
      if (!active()) return;
      audio?.prepare();
      return () => audio?.release();
    });
    effect(() => {
      if (!active()) return;
      // Native text fields keep editing keys and the window can have no
      // focused view at all. Observe the key, but never consume it.
      const keys = [
        "left",
        "right",
        "up",
        "down",
        "home",
        "end",
        "pageup",
        "pagedown",
        "backspace",
        "delete",
        "enter",
        "tab",
        "space",
        "escape",
        "mod+left",
        "mod+right",
        "mod+up",
        "mod+down",
        "mod+a",
        "mod+v",
        "mod+x",
        ...Array.from("abcdefghijklmnopqrstuvwxyz0123456789", (key) => key),
        ...Array.from("abcdefghijklmnopqrstuvwxyz", (key) => "shift+" + key),
      ];
      return keymap.bind(Object.fromEntries(keys.map((k) => [k, input])), {
        when: "always",
        passThrough: true,
        repeat: true,
      });
    });
    cleanup(() => {
      stop();
      limit = 0;
    });
  }
  return {
    bindings,
    remaining,
    exploded,
    warning,
    message,
    input,
    mount,
    duration,
    select(value: number) {
      if (![0, 10, 20, 60, 300].includes(value)) return;
      edit(() => {
        data().preferences.challenge = value;
      });
    },
  };
}
