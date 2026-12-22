import { cleanup, effect, Text, View, windowSize, type InputRef } from "nsh";
import type { ApplicationState } from "../state/application";
import { editTime } from "../core/home";
import { InspirationInput } from "./InspirationInput";

export function QuickNote(p: {
  app: ApplicationState;
  attach: (ref: InputRef) => void;
}) {
  const { quickNote: m, closing } = p.app;
  cleanup(closing.beforeLeave(m.commit));
  cleanup(() => {
    if (m.composing()) {
      m.composing.set(false);
      closing.composing.set(false);
    }
    m.commit();
  });
  effect(() => {
    if (!m.message()) return;
    const timer = setTimeout(() => m.message.set(""), 2400);
    return () => clearTimeout(timer);
  });
  return (
    <View class="gap-3 grow">
      <InspirationInput
        home
        value={m.value}
        change={m.change}
        tags={() => (m.adding() ? [] : m.tags())}
        limit={Math.max(
          300,
          m.adding() ? 0 : (m.latest()?.content.length ?? 0),
        )}
        attach={p.attach}
        focus={m.start}
        blur={m.commit}
        compose={(v) => {
          m.composing.set(v);
          closing.composing.set(v);
        }}
        input={{
          testID: "homeNote",
          accessibilityLabel: "灵感速记输入",
          placeholder: "点击记录灵感...",
          class:
            "grow rounded-xl px-4 py-[14px] border border-[#cbc6bf] focus:border-[#be988f] dark:border-[#625d54] bg-[#9678570f] text-[#27251f] dark:text-[#faf7ef]",
          style: {
            minHeight: Math.min(142, Math.max(100, windowSize().height * 0.14)),
            fontFamily: "Songti SC",
            fontSize: 12,
            lineHeight: 19.2,
          },
        }}
      />
      {!m.adding() && m.latest() ? (
        <Text
          testID="noteUpdated"
          class="text-right text-xs text-[#655e56] dark:text-[#cec6bb]"
          style={{ fontFamily: "Songti SC", lineHeight: 16.5 }}
        >
          {"最近更新 " + editTime(m.latest()?.sparkUpdated ?? 0)}
        </Text>
      ) : null}
      {m.message() ? (
        <Text
          role="status"
          class="absolute text-xs left-0 bottom-0 text-[#4c6a52] dark:text-[#a4c99d]"
          style={{ pointerEvents: "none" }}
        >
          {m.message()}
        </Text>
      ) : null}
    </View>
  );
}
