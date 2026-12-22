import {
  effectiveTerms,
  updateTerms,
  addTerm,
  toggleBuiltin,
  removeTerm,
} from "../core/lexicon";
import { tagOf } from "../core/cards";
import { defaults } from "../core/library";
import { validInk } from "../core/skin";
import {
  adjustTypography,
  layoutLineHeight,
  ratioHeight,
  storedRatio,
  type FontDimension,
} from "../core/paperLayout";
import { createSensitiveCheck } from "./sensitive";
import { signal, computed, pixelRatio } from "nsh";
import { scan } from "../core/desk";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createDesk({ b, c, data, edit }: Session, nav: Navigation) {
  const prefs = () => data().preferences;
  const { dictionary, sensitive } = createSensitiveCheck({ c, data }, nav);
  const focus = signal(false);
  const result = signal<{
    chapter: ReturnType<typeof c>;
    body: string;
    dictionary: ReturnType<typeof dictionary>;
    message: string;
  } | null>(null);
  function change(
    key: "fontSize" | "lineHeight" | "contentWidth",
    delta: number,
  ) {
    edit(() => {
      const style = prefs();
      if (key === "contentWidth")
        style.contentWidth = Math.max(
          30,
          Math.min(100, style.contentWidth + delta),
        );
      else if (key === "fontSize") {
        const ratio = storedRatio(style);
        style.fontSize = Math.max(12, Math.min(32, style.fontSize + delta));
        if (ratio) style.lineHeight = ratioHeight(style.fontSize, ratio);
      } else {
        style.fontLineHeight = 0;
        style.lineHeight = Math.min(96, style.lineHeight + delta);
      }
      style.lineHeight = Math.max(style.fontSize + 4, style.lineHeight);
    });
  }
  function check() {
    const body = c().body;
    result.set({
      chapter: c(),
      body,
      dictionary: dictionary(),
      message: scan(body, effectiveTerms(dictionary())),
    });
  }
  function report() {
    const last = result();
    return last &&
      last.chapter === c() &&
      last.body === c().body &&
      last.dictionary === dictionary()
      ? last.message
      : "";
  }
  return {
    prefs,
    lineHeight: computed(() => layoutLineHeight(prefs(), pixelRatio())),
    dictionary,
    sensitive,
    change,
    size: (key: FontDimension, value: number) =>
      edit(() => adjustTypography(prefs(), key, value)),
    bold: () =>
      edit(() => {
        prefs().fontBold = !prefs().fontBold;
      }),
    color: (hex: string) => {
      if (!validInk(hex)) return;
      edit(() => {
        prefs().fontColor = hex;
      });
    },
    resetEditorPreferences: () =>
      edit(() => {
        // The source font popover resets editor preferences, including
        // writing aids and the phone viewport. Keep the rest of the library.
        const keys = [
          "fontBold",
          "fontColor",
          "fontSize",
          "lineHeight",
          "fontLineHeight",
          "contentWidth",
          "firstLineIndent",
          "paragraphGap",
          "rulerStyle",
          "grid",
          "alignMode",
          "entityHighlightEnabled",
          "quickPolish",
          "tone",
          "typingEffect",
          "challenge",
          "typewriter",
          "focusMode",
          "phoneWidth",
          "shape",
        ] as const;
        Object.assign(
          prefs(),
          Object.fromEntries(keys.map((key) => [key, defaults[key]])),
        );
      }),
    plainDraft: signal(false),
    paragraphGap: () =>
      edit(() => {
        prefs().paragraphGap = !prefs().paragraphGap;
      }),
    indent: () =>
      edit(() => {
        prefs().firstLineIndent = !prefs().firstLineIndent;
      }),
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
          linked.sparkUpdated = Date.now();
        }
      }),
    terms: (v: string) => edit(() => updateTerms(prefs(), v)),
    toggleBuiltin: (word: string) => edit(() => toggleBuiltin(prefs(), word)),
    addTerm: (word: string, type: number) => {
      const next = { ...prefs() };
      const message = addTerm(next, word, type);
      if (message.startsWith("已")) edit(() => Object.assign(prefs(), next));
      return message;
    },
    removeTerm: (word: string) => edit(() => removeTerm(prefs(), word)),
    toggleBackup: () =>
      edit(() => {
        prefs().autoBackup = !prefs().autoBackup;
      }),
  };
}
