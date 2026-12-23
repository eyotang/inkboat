import { interfaceFont } from "../ui/typography";
import { View, Text, signal, keymap, cleanup } from "nsh";
import { Dialog, Button, Input } from "nsh/base";
import { dailyTarget } from "../core/writingPlan";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";

export function WritingPlanSettings(p: {
  app: ApplicationState;
  close: () => void;
  saved: () => void;
}) {
  const plan = p.app.writingPlan,
    theme = () => colors(p.app);
  const input = signal(String(plan.progress().target || 100)),
    focused = signal(false),
    error = signal("");
  function save() {
    const target = dailyTarget(input());
    if (target === null) return error.set("请输入 100 至 20,000 之间的字数");
    if (!plan.save(target)) return error.set("保存失败，请检查书库状态");
    p.saved();
  }
  function step(delta: number) {
    input.set(
      String(
        Math.max(
          100,
          Math.min(20000, Math.round(Number(input()) || 0) + delta),
        ),
      ),
    );
    error.set("");
  }
  cleanup(
    keymap.bind(
      {
        up: () => {
          if (focused()) step(100);
        },
        down: () => {
          if (focused()) step(-100);
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  const arrow = (increase: boolean) => (
    <Button
      testID={increase ? "planIncrease" : "planDecrease"}
      class={
        "h-[15px] w-8 items-center justify-center hover:bg-[#96867522]" +
        feedback
      }
      disabled={increase ? Number(input()) >= 20000 : Number(input()) <= 100}
      accessibilityLabel={increase ? "增加 100 字" : "减少 100 字"}
      onPress={() => step(increase ? 100 : -100)}
    >
      <Glyph
        name={increase ? "up" : "angleDown"}
        size={9}
        color={theme().secondary + "a0"}
      />
    </Button>
  );
  return (
    <Dialog
      open
      animation="fade"
      class="m-auto w-[380px] rounded-lg border border-[#90857452] shadow-lg"
      testID="writingPlanSettings"
      accessibilityLabel="设置每日码字计划"
      style={{ backgroundColor: theme().surface + "e3" }}
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(4px)",
        maskImage: "linear-gradient(#fff,#fff)",
      }}
      onOpenChange={(e) => {
        if (!e.open) p.close();
      }}
    >
      <View class="h-[46px] flex-row items-center px-[14px] gap-3 border-b border-[#96887534]">
        <View
          class="w-1 h-4 rounded-sm"
          style={{ backgroundColor: theme().accent }}
        />
        <Text
          class="flex-1"
          style={{
            fontFamily: interfaceFont,
            fontSize: 18,
            fontWeight: "bold",
            letterSpacing: 1,
            color: theme().ink,
          }}
        >
          设置每日码字计划
        </Text>
        <Button
          class={"h-6 w-6 justify-center items-center" + feedback}
          accessibilityLabel="关闭计划设置"
          onPress={p.close}
        >
          <Glyph name="close" size={12} color={theme().secondary} />
        </Button>
      </View>
      <View class="py-3 px-[14px] gap-3">
        <View
          class="flex-row items-center border rounded-md h-8"
          style={{
            borderColor: focused() ? theme().accent : theme().secondary + "60",
            backgroundColor: theme().surface,
          }}
        >
          <Input
            testID="writingPlanTarget"
            class="h-[30px] flex-1 pl-8"
            style={{ color: theme().ink, textAlign: "center", fontSize: 14 }}
            value={input()}
            keyboardType="numeric"
            onFocus={() => focused.set(true)}
            onBlur={() => focused.set(false)}
            onChange={(e) => {
              input.set(e.value);
              error.set("");
            }}
            onSubmit={save}
          />
          <View class="border-l border-[#96867555]">
            {arrow(true)}
            <View class="h-px bg-[#96867555]" />
            {arrow(false)}
          </View>
        </View>
        <Text
          class="h-[16.5px]"
          style={{
            fontFamily: interfaceFont,
            fontSize: 12,
            color: error() ? theme().accent : theme().secondary,
          }}
        >
          {error() || "设置后用于统计今日计划达成情况。"}
        </Text>
      </View>
      <View class="flex-row justify-end items-center gap-3 px-[14px] h-[63px] border-t border-[#96887534]">
        <Button
          class={
            "rounded-md border border-[#96867580] w-[70px] h-[38px] justify-center items-center hover:bg-[#96867520]" +
            feedback
          }
          onPress={p.close}
          testID="planCancel"
        >
          <Text
            style={{
              color: theme().secondary,
              fontFamily: interfaceFont,
              fontSize: 15,
            }}
          >
            取消
          </Text>
        </Button>
        <Button
          class={
            "flex-row gap-1.5 rounded-md w-[90px] h-[38px] justify-center items-center hover:opacity-90" +
            feedback
          }
          style={{ backgroundColor: theme().accent }}
          testID="planSave"
          onPress={save}
        >
          <Glyph name="featherPointed" size={14} color="#fff" />
          <Text
            class="text-white"
            style={{ fontFamily: interfaceFont, fontSize: 15 }}
          >
            保存
          </Text>
        </Button>
      </View>
    </Dialog>
  );
}
