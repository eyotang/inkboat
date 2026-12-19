import { tagOf } from "../core/cards";
import { signal } from "nsh";
import { scan } from "../core/desk";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createDesk({ b, c, data, edit }: Session, nav: Navigation) {
  const prefs = () => data().preferences;
  const focus = signal(false);
  const result = signal<{
    body: string;
    terms: string;
    message: string;
  } | null>(null);
  function change(key: "fontSize" | "lineHeight", delta: number) {
    edit(() => {
      const style = prefs();
      if (key === "fontSize")
        style.fontSize = Math.max(12, Math.min(32, style.fontSize + delta));
      else style.lineHeight = Math.min(64, style.lineHeight + delta);
      style.lineHeight = Math.max(style.fontSize + 4, style.lineHeight);
    });
  }
  function check() {
    const body = c().body,
      terms = prefs().terms;
    result.set({ body, terms, message: scan(body, terms) });
  }
  function report() {
    const last = result();
    return last && last.body === c().body && last.terms === prefs().terms
      ? last.message
      : "";
  }
  return {
    prefs,
    change,
    check,
    report,
    focus,
    concentrate() {
      nav.enter();
      focus.set(true);
    },
    jot: (v: string) =>
      edit(() => {
        b().jot = v;
        const linked = b().cards.find((x) => x.syncJot);
        if (linked) {
          linked.content = v;
          linked.tag = tagOf(v);
        }
      }),
    terms: (v: string) =>
      edit(() => {
        prefs().terms = v;
      }),
  };
}
