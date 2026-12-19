import { signal } from "nsh";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createPanes(
  disk: Desktop,
  { data, edit }: Session,
  nav: Navigation,
) {
  const message = signal("");
  type Kind = Parameters<Desktop["pane"]>[0];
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
    message,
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
    resize: (n: number) => handles.get("pet")?.resize(n, n - 28),
  };
}
