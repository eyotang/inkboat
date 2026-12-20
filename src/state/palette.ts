import { signal } from "nsh";
import { paletteResults } from "../core/palette";
import type { Session } from "./session";
export function createPalette(session: Session) {
  const visible = signal(false),
    fromHome = signal(false),
    text = signal(""),
    cursor = signal(0),
    detail = signal("");
  const results = () => paletteResults(session.data().books, text());
  function search(q: string) {
    text.set(q);
    cursor.set(0);
  }
  function move(step: number) {
    const n = results().length;
    if (n) cursor.set((cursor() + step + n) % n);
  }
  function toggle() {
    if (!session.ready()) return;
    search("");
    fromHome.set(false);
    detail.set("");
    visible.set(!visible());
  }
  return {
    visible,
    fromHome,
    text,
    cursor,
    detail,
    results,
    search,
    move,
    toggle,
  };
}
