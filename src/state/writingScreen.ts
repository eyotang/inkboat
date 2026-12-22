import { cleanup, computed, effect, signal, untracked } from "nsh";
import type { Desktop } from "../persistence/ports";

// Only undo a mode change initiated by this writing session. The green
// window button and system shortcuts can change the mode independently.
export function createWritingScreen(
  win: ReturnType<Desktop["window"]>,
  onShelf: () => boolean,
  concentrating: () => boolean,
) {
  const active = computed(() => win.mode() === "fullScreen");
  const warning = signal("");
  let previous: "normal" | "maximized" = "normal";
  let owner: "writing" | "focus" | undefined;
  let pending: "enter" | "exit" | undefined;
  let restoreOnEntry = false;
  let timer: number | undefined;

  function failed() {
    pending = undefined;
    if (!active()) owner = undefined;
    warning.set(active() ? "未能退出全屏，请重试" : "当前窗口未能进入全屏");
    timer = setTimeout(() => warning.set(""), 2500);
  }
  function request(target: "enter" | "exit") {
    clearTimeout(timer);
    warning.set("");
    pending = target;
    timer = setTimeout(failed, 4000);
    try {
      win.set(target === "enter" ? "fullScreen" : previous);
    } catch {
      clearTimeout(timer);
      failed();
    }
  }
  function enter(from: "writing" | "focus") {
    const mode = win.mode();
    if (pending || mode === "fullScreen") return;
    previous = mode;
    owner = from;
    restoreOnEntry = false;
    request("enter");
  }
  function toggle() {
    if (pending) return;
    if (active()) request("exit");
    else enter("writing");
  }
  effect(() => {
    const mode = win.mode(),
      full = mode === "fullScreen",
      shelf = onShelf(),
      focus = concentrating();
    untracked(() => {
      // AppKit can complete the transition after the user left the book.
      if (pending === "enter" && (shelf || (owner === "focus" && !focus)))
        restoreOnEntry = true;
      if (pending && full === (pending === "enter")) {
        pending = undefined;
        clearTimeout(timer);
      }
      if (pending) return;
      if (!full) {
        owner = undefined;
        previous = mode;
      } else if (
        owner &&
        (restoreOnEntry || shelf || (owner === "focus" && !focus))
      ) {
        request("exit");
      }
    });
  });
  cleanup(() => clearTimeout(timer));
  return { active, toggle, warning, enterFocus: () => enter("focus") };
}
