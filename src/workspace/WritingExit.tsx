import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import { signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { launch } from "../state/commands";
import { colors } from "./Skin";

import { formatWords } from "../core/writingPlan";

export function WritingExit(p: { app: ApplicationState; close: () => void }) {
  const { session, navigation, closing } = p.app;
  const colorsOf = () => colors(p.app);
  const progress = p.app.writingPlan.progress;
  const hint = () =>
    !progress().target
      ? "还没有设置今日计划，设定目标更有动力哦。"
      : !progress().available
        ? "部分旧记录无法补算，今日进度暂不可用。"
        : !progress().remaining
          ? "今日计划已完成，太棒了！"
          : "距离目标还差 " +
            formatWords(progress().remaining) +
            " 字，继续冲刺吧！";
  const busy = signal(false),
    error = signal("");
  const owner = session.b();
  const close = () => {
    if (!busy()) p.close();
  };
  async function leave() {
    if (busy() || !closing.flush()) return;
    busy.set(true);
    error.set("");
    try {
      if (session.repo.current()) {
        const saved = await session.repo.drain();
        if (saved.primary === "failed" || saved.copy === "failed") {
          error.set("保存未完成，请继续创作并重试保存。");
          return;
        }
        if (saved.revision !== session.repo.current()) {
          error.set("正文已变化，请再次确认。");
          return;
        }
      }
      if (session.b() !== owner || !session.ready() || !closing.flush()) return;
      p.close();
      navigation.leave();
      launch(p.app, "我的作品", true);
    } catch {
      error.set("无法确认保存状态，请继续创作并检查本地备份。");
    } finally {
      busy.set(false);
    }
  }
  return (
    <TopDialog
      open
      accessibilityLabel="退出确认"
      class="w-[420px] max-w-full rounded-lg border border-[#97897147] shadow-md"
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(3px)",
        maskImage: "linear-gradient(#fff, #fff)",
      }}
      style={{ backgroundColor: colorsOf().surface + "e0" }}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
    >
      <View class="h-[46px] flex-row items-center px-[14px] gap-3 border-b border-[#96887534]">
        <View
          class="w-1 h-4 rounded-sm"
          style={{ backgroundColor: colorsOf().accent }}
        />
        <Text
          style={{
            fontFamily: interfaceFont,
            fontWeight: "bold",
            fontSize: 18,
            letterSpacing: 1,
            color: colorsOf().ink,
          }}
        >
          确定要离开书房？
        </Text>
      </View>
      <View class="gap-4 px-[14px] py-3">
        <View class="flex-row gap-2 items-baseline" testID="sessionWords">
          <Text
            style={{
              fontFamily: interfaceFont,
              fontSize: 16,
              color: colorsOf().ink,
            }}
          >
            本次码字
          </Text>
          <Text
            style={{
              fontFamily: "Menlo",
              fontWeight: "bold",
              fontSize: 28,
              color: dark() ? "#ffbaa7" : colorsOf().accent,
            }}
          >
            {formatWords(
              session.ledger.total(owner, p.app.desk.prefs().wordCountMode),
            )}
          </Text>
          <Text
            style={{
              fontFamily: interfaceFont,
              fontSize: 16,
              color: colorsOf().ink,
            }}
          >
            字
          </Text>
        </View>
        <View class="min-h-[77px] rounded-xl border border-[#9a886e34] px-4 py-3 gap-2 bg-[#e8e5de59] dark:bg-[#ffffff0a]">
          <View class="flex-row items-center">
            <Text
              class="flex-1"
              style={{
                fontFamily: interfaceFont,
                fontSize: 16,
                color: colorsOf().ink,
              }}
            >
              今日计划进度
            </Text>
            <Text
              style={{
                fontSize: 18,
                fontFamily: interfaceFont,
                color: dark() ? "#ffbaa7" : colorsOf().accent,
              }}
            >
              {progress().available ? progress().percent + "%" : "—"}
            </Text>
          </View>
          <Text
            style={{
              fontSize: 13,
              fontFamily: interfaceFont,
              color: colorsOf().secondary,
            }}
          >
            {hint()}
          </Text>
        </View>
        {error() ? (
          <Text class="text-xs text-[#ae3022] dark:text-[#ffbba2]">
            {error()}
          </Text>
        ) : null}
      </View>
      <View class="flex-row items-center justify-end px-[14px] py-3 gap-3 border-t border-[#96887534] bg-[#e8e5de70] dark:bg-[#ffffff08]">
        <Button
          disabled={busy()}
          class={
            "h-[38px] rounded-md border border-[#83745d70] bg-[#fbfaf68c] dark:bg-[#ffffff0b] items-center justify-center px-5 hover:opacity-75" +
            feedback
          }
          onPress={close}
        >
          <Text
            class="text-sm"
            style={{ fontFamily: interfaceFont, color: colorsOf().secondary }}
          >
            继续创作
          </Text>
        </Button>
        <Button
          disabled={busy() || closing.composing()}
          class={
            "flex-row items-center justify-center gap-1.5 rounded-md px-[21px] h-[38px] shadow-md hover:opacity-85" +
            feedback
          }
          style={{ backgroundColor: colorsOf().accent }}
          onPress={() => void leave()}
        >
          <Glyph name="rightFromBracket" size={14} color="#ffffff" />
          <Text class="text-sm text-white" style={{ fontFamily: interfaceFont }}>
            {busy() ? "正在保存" : "退出书籍"}
          </Text>
        </Button>
      </View>
    </TopDialog>
  );
}
