import { computed, Text, View } from "nsh";
import type { ApplicationState } from "../state/application";
import { sensitiveSpans } from "../core/lexicon";
import { colors } from "./Skin";

// The native Input owns the IME and undo stack. Mirror only the ink of its
// underlines, in the same scroll container and with the same text metrics.
export function PlainSensitiveMarks(p: {
  app: ApplicationState;
  top: () => number;
  inset: () => number;
}) {
  const { desk, session, closing } = p.app;
  const body = computed(() => session.c().body);
  const runs = computed(() => {
    const words = desk.sensitive().words;
    if (!words.length || closing.composing()) return [];
    const text = body();
    const runs: { text: string; marked: boolean }[] = [];
    let at = 0;
    for (const { start, end } of sensitiveSpans(text, words)) {
      if (at < start) runs.push({ text: text.slice(at, start), marked: false });
      runs.push({ text: text.slice(start, end), marked: true });
      at = end;
    }
    if (at && at < text.length)
      runs.push({ text: text.slice(at), marked: false });
    return runs;
  });
  const { prefs } = desk;
  return (
    <View
      class="absolute inset-0"
      accessible={false}
      style={{ pointerEvents: "none" }}
    >
      {runs().length ? (
        <Text
          allowFontScaling={false}
          accessible={false}
          testID="plainSensitiveMarks"
          class="absolute right-0"
          style={{
            pointerEvents: "none",
            left: body().includes("\n") ? 0 : p.inset(),
            top: p.top(),
            color: "#00000000",
            fontFamily: p.app.fonts.family() || undefined,
            fontSize: prefs().fontSize,
            textAlign: prefs().alignMode,
            fontWeight: prefs().fontBold ? 700 : 400,
            letterSpacing: prefs().fontSize * 0.05,
            lineHeight: desk.lineHeight(),
          }}
        >
          {runs().map((run) => (
            <Text
              style={
                run.marked
                  ? {
                      textDecorationLine: "underline",
                      textDecorationColor: colors(p.app).danger.fill,
                      textDecorationThickness: 1.5,
                      textDecorationStyle: "wavy",
                      textUnderlineOffset: 4,
                    }
                  : {}
              }
            >
              {run.text}
            </Text>
          ))}
        </Text>
      ) : null}
    </View>
  );
}
