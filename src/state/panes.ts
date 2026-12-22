import { createReadingScroll } from "./readingScroll";
import { createPet } from "./pet";
import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createPanes(disk: Desktop, session: Session, nav: Navigation) {
  const { data, edit } = session;
  const message = signal("");
  type Kind = "phone" | "reference";
  const handles = new Map<Kind, ReturnType<Desktop["pane"]>>();
  function show(kind: Kind, render: () => unknown) {
    try {
      handles.set(kind, disk.pane(kind, render));
      message.set("");
      nav.enter();
    } catch {
      message.set("当前宿主无法打开独立窗口");
    }
  }
  function close(kind: Kind) {
    handles.get(kind)?.close();
    handles.delete(kind);
  }
  const prefs = () => data().preferences;
  return {
    pet: createPet(disk),
    scroll: createReadingScroll(session),
    message,
    story: (render: () => unknown, onClose: () => void) =>
      disk.pane("story", render, undefined, onClose),
    show,
    close,
    prefs,
    width: (n: number) =>
      edit(() => {
        prefs().phoneWidth = n;
      }),
    shape: (v: string) =>
      edit(() => {
        prefs().shape = v;
      }),
  };
}
