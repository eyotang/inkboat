import {
  Scroll,
  View,
  Text,
  signal,
  computed,
  cleanup,
  windowSize,
  createAnimatedValue,
  effect,
  reduceMotion,
} from "nsh";
import { Button, Tooltip } from "nsh/base";
import {
  duration,
  formatWords,
  panelPosition,
  type PlanPoint,
} from "../core/writingPlan";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { PlanFooter, PlanInk, PlanPaper } from "./PlanInk";
import { DeskNotice } from "./DeskNotice";
import { WritingPlanSettings } from "./WritingPlanSettings";
import { colors } from "./Skin";

export function WritingPlan(p: { app: ApplicationState }) {
  const { app } = p,
    plan = app.writingPlan,
    progress = plan.progress;
  const tone = () => colors(app),
    accent = () => (dark() ? "#ffb39b" : tone().accent);
  const now = signal(Date.now()),
    settings = signal(false),
    notice = signal(false);
  const tick = setInterval(() => now.set(Date.now()), 1000);
  const reading = computed(() => plan.read(now()));
  const writing = computed(() => reading().status === "静心书写中");
  const opacity = createAnimatedValue(1);
  effect(() => {
    if (!writing() || reduceMotion()) return;
    void opacity.keyframes([1, 0.45, 1], {
      duration: 2000,
      easing: "easeInOut",
      iterations: "infinite",
    });
    return () => opacity.set(1);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    clearInterval(tick);
    clearTimeout(timer);
  });
  const moving = signal<PlanPoint | null>(null);
  const place = () =>
    panelPosition(
      moving() ?? plan.position(),
      windowSize().width,
      windowSize().height,
    );
  let start: ReturnType<typeof place> | undefined,
    grab = { x: 0, y: 0 };
  const max = () =>
    Math.min(windowSize().height - 24, progress().footer[1] ? 613.5 : 609.5);
  function finish() {
    settings.set(false);
    notice.set(true);
    clearTimeout(timer);
    timer = setTimeout(() => notice.set(false), 2200);
  }
  const headerButton = (
    icon: "close" | "sliders",
    label: string,
    press: () => void,
  ) => (
    <Button
      class={
        "rounded-full h-[30px] w-[30px] border border-[#988e7e40] items-center justify-center hover:bg-[#99897127]" +
        feedback
      }
      style={{ backgroundColor: tone().surface + "a6" }}
      testID={icon === "close" ? "planClose" : "planSettings"}
      accessibilityLabel={label}
      onPress={press}
      tooltip={
        <Tooltip class="rounded bg-[#423c34] px-2 py-1">
          <Text class="text-xs text-white">{label}</Text>
        </Tooltip>
      }
    >
      <Glyph name={icon} size={13} color={tone().secondary} />
    </Button>
  );
  const card = (
    icon: IconName,
    label: string,
    id: "words" | "speed" | "writing" | "idle",
    unit = "",
  ) => {
    const value = () =>
      unit ? formatWords(reading()[id]) : duration(reading()[id]);
    return (
      <View
        class="flex-row items-center gap-3 rounded-xl border border-[#988e7e40] px-[14px]"
        style={{
          width: 145,
          height: unit ? 70.5 : 66.5,
          backgroundColor: tone().surface + "c4",
        }}
      >
        <View class="w-[22px] items-center opacity-85">
          <Glyph name={icon} size={18} color={accent()} />
        </View>
        <View class="flex-1 gap-[3px]">
          <Text
            style={{
              fontSize: 12,
              letterSpacing: 0.6,
              color: tone().secondary,
            }}
          >
            {label}
          </Text>
          <View
            class="flex-row items-baseline gap-1"
            style={{ height: unit ? 23 : 19 }}
          >
            <Text
              testID={"plan-" + id}
              class="line-clamp-1"
              style={{
                color: tone().ink,
                fontFamily: unit ? "Songti SC" : "Menlo",
                fontSize: unit
                  ? Math.min(
                      19,
                      ((id === "speed" ? 56 : 66) * 1.72) /
                        Math.max(value().length, 1),
                    )
                  : 16,
                fontWeight: 600,
                lineHeight: unit ? 23 : 19,
              }}
            >
              {value()}
            </Text>
            {unit ? (
              <Text
                style={{
                  fontFamily: "Songti SC",
                  fontSize: 11,
                  color: tone().secondary,
                }}
              >
                {unit}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    );
  };
  return (
    <>
      <View
        class="absolute rounded-lg shadow-xl border overflow-hidden"
        testID="writingPlanPanel"
        style={{
          ...place(),
          width: 340,
          height: max(),
          backgroundColor: tone().surface,
          borderColor: tone().secondary + "36",
        }}
      >
        <PlanPaper />
        <View class="flex-row items-center pt-[14px] pb-[10px] px-4 h-[54px] gap-2">
          <View
            class="flex-1 h-full flex-row gap-2 items-center"
            testID="planDrag"
            style={{ cursor: "move" }}
            onPanStart={(e) => {
              start = place();
              grab = { x: e.origin.x - start.left, y: e.origin.y - start.top };
            }}
            onMouseMove={(e) => {
              if (start && e.pressedButton === "left")
                moving.set({
                  x: e.pagePosition.x - grab.x,
                  y: e.pagePosition.y - grab.y,
                });
            }}
            onPanEnd={(e) => {
              if (start && !e.cancelled) {
                const last = panelPosition(
                  {
                    x: start.left + e.translation.x,
                    y: start.top + e.translation.y,
                  },
                  windowSize().width,
                  windowSize().height,
                );
                plan.move({ x: last.left, y: last.top });
              }
              moving.set(null);
              start = undefined;
            }}
          >
            <Glyph name="featherPointed" size={15} color={accent()} />
            <Text
              style={{
                fontFamily: "Songti SC",
                fontWeight: "bold",
                fontSize: 15,
                letterSpacing: 1.2,
                color: tone().ink,
              }}
            >
              砚舟 · 码字记录
            </Text>
          </View>
          {headerButton("sliders", "设置每日码字计划", () => {
            if (app.closing.flush()) settings.set(true);
          })}
          {headerButton("close", "关闭码字记录", plan.toggle)}
        </View>
        <Scroll class="flex-1" testID="planScroll">
          <View class="items-center pt-0.5 px-[18px] pb-4">
            <View
              testID="planStatus"
              class="flex-row items-center justify-center gap-2 h-[32.5px] px-4 border rounded-full border-[#988e7e40] bg-[#988e7e15]"
            >
              <View
                class="w-2 h-2 rounded-full"
                style={{
                  opacity,
                  backgroundColor: writing() ? accent() : tone().secondary,
                }}
              />
              <Text
                style={{ fontSize: 13, letterSpacing: 0.65, color: tone().ink }}
              >
                {reading().status}
              </Text>
            </View>
            <Text
              class="mt-2.5 h-5 mb-3"
              style={{
                fontSize: 14,
                fontFamily: "Songti SC",
                letterSpacing: 1.12,
                color: tone().secondary,
              }}
            >
              今日计划{" "}
              {progress().target
                ? formatWords(progress().target) + " 字"
                : "未设置"}
            </Text>
            <PlanInk app={app} />
            <View class="gap-3 mt-4 mb-4" testID="planGrid">
              <View class="flex-row gap-3">
                {card("penNib", "本次码字", "words", "字")}
                {card("gaugeHigh", "码字速率", "speed", "字/时")}
              </View>
              <View class="flex-row gap-3">
                {card("clockSolid", "专注时间", "writing")}
                {card("mugHot", "空闲时间", "idle")}
              </View>
            </View>
            <PlanFooter app={app} />
          </View>
        </Scroll>
      </View>
      {settings() ? (
        <WritingPlanSettings
          app={app}
          close={() => settings.set(false)}
          saved={finish}
        />
      ) : null}
      {notice() ? (
        <DeskNotice app={app} testID="planUpdated" message="已更新写作计划" success />
      ) : null}
    </>
  );
}
