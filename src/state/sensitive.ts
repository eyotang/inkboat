import { computed, effect, linkedSignal, untracked } from "nsh";
import { scanSensitiveText } from "../core/lexicon";
import type { Session } from "./session";
import type { Navigation } from "./navigation";

export function createSensitiveCheck(
  { c, data }: Pick<Session, "c" | "data">,
  nav: Navigation,
) {
  const terms = computed(() => data().preferences.terms);
  const quotedTerms = computed(() => data().preferences.quotedTerms);
  const disabledTerms = computed(() => data().preferences.disabledTerms);
  const termTypes = computed(() => data().preferences.termTypes);
  const dictionary = computed(() => ({
    terms: terms(),
    quotedTerms: quotedTerms(),
    disabledTerms: disabledTerms(),
    termTypes: termTypes(),
  }));
  const chapter = computed(c),
    body = computed(() => c().body);
  // Keep the same key while typing, including the first key after clearing.
  const reset = computed<object>((previous) =>
    body() && previous ? previous : {},
  );
  // A document edit moves existing underlines immediately. Discover new
  // words after a typing pause. Reset on chapter/dictionary changes, blank
  // drafts and leaving the desk, without writing a signal inside an effect.
  const source = computed(() =>
    nav.shelf()
      ? null
      : { owner: chapter(), lexicon: dictionary(), reset: reset() },
  );
  const checkedText = linkedSignal(() => (source() ? untracked(body) : ""));
  const sensitive = computed(() =>
    scanSensitiveText(checkedText(), dictionary()),
  );
  effect(() => {
    if (!source()) return;
    const text = body();
    if (!text || text === checkedText()) return;
    const timer = setTimeout(() => checkedText.set(text), 1200);
    return () => clearTimeout(timer);
  });
  return { dictionary, sensitive };
}
