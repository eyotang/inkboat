import { ShareNote } from "./SparkMedia";
import { bookLabel } from "../core/identity";
import { interfaceFont } from "../ui/typography";
import { cleanup, Text, View, windowSize, type InputRef } from "nsh";
import type { ApplicationState } from "../state/application";
import { editTime } from "../core/home";
import { InspirationInput } from "./InspirationInput";

export function QuickNote(p: {
  app: ApplicationState;
  attach: (ref: InputRef) => void;
}) {
  const { quickNote: m, closing } = p.app;
  p.app.toast.bind("quickShare", p.app.sparks.message);
  cleanup(closing.beforeLeave(m.commit));
  cleanup(() => {
    if (m.composing()) {
      m.composing.set(false);
      closing.composing.set(false);
    }
    m.commit();
  });
  return (
    <View class="gap-3 grow">
      <Text
        class="text-xs text-[#655e56] dark:text-[#cec6bb]"
        testID="homeNoteScope"
      >
        {p.app.session.untouched()
          ? "仅本书 · 保存将创建《" +
            bookLabel(p.app.session.data(), p.app.session.b()) +
            "》"
          : "仅本书 · 《" +
            bookLabel(p.app.session.data(), p.app.session.b()) +
            "》"}
      </Text>
      <InspirationInput
        rejectPath={(text) => p.app.toast.show("sparkDrop", text, "warning")}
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
          placeholder: "本书速记，失焦保存后可选择分享…",
          class:
            "grow rounded-xl px-4 py-[14px] border border-[#cbc6bf] focus:border-[#be988f] dark:border-[#625d54] bg-[#9678570f] text-[#27251f] dark:text-[#faf7ef]",
          style: {
            minHeight: Math.min(142, Math.max(100, windowSize().height * 0.14)),
            fontFamily: interfaceFont,
            fontSize: 12,
            lineHeight: 19.2,
          },
        }}
      />
      {!m.adding() && m.latest() ? (
        <View class="gap-1">
          <ShareNote app={p.app} card={m.latest} />
          <Text
            testID="noteUpdated"
            class="text-right text-xs text-[#655e56] dark:text-[#cec6bb]"
            style={{ fontFamily: interfaceFont, lineHeight: 16.5 }}
          >
            {"最近更新 " + editTime(m.latest()?.sparkUpdated ?? 0)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
