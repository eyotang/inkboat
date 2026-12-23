import { interfaceFont } from "../ui/typography";
import { typingEffects } from "../core/library";
import { typingSounds } from "../core/typingSound";
import { baselines } from "../core/typewriter";
import { View, Text, signal, windowSize, effect, Scroll } from "nsh";
import { Button } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { writingAnchor } from "./WritingStyle";
import { colors } from "./Skin";
import { Glyph, type IconName } from "../ui/Glyph";

export function WritingPreferences(p: {
  app: ApplicationState;
  palette: () => void;
  skins: () => void;
  close: () => void;
}) {
  const { app } = p;
  const hidden = signal(false),
    hovering = signal(""),
    anchor = signal({ x: 0, y: 100 });
  effect(() => {
    windowSize();
    let alive = true;
    void writingAnchor(app, "偏好")
      ?.measure()
      .then((r) => {
        if (alive && r)
          anchor.set({
            x: r.pagePosition.x,
            y: r.pagePosition.y + r.bounds.size.height + 8.5,
          });
      });
    return () => {
      alive = false;
    };
  });
  const width = () => Math.min(320, windowSize().width - 20);
  const left = () =>
    Math.min(Math.max(10, anchor().x), windowSize().width - width() - 10);
  const height = () => Math.min(666, windowSize().height - anchor().y - 12);
  const titleStyle = { fontFamily: interfaceFont };
  const m = app.entities;
  const { appearance, challenge, paper, desk } = app;
  const { prefs } = desk;
  const accent = () => (dark() ? "#e99a77" : colors(app).accent);
  const danger = () => (dark() ? "#ffb7ac" : "#b91c1c");
  const label = (name: string, icon: IconName, warning = false) => (
    <View class="flex-row gap-1.5 items-center" style={{ minHeight: 16.5 }}>
      <Glyph
        name={icon}
        size={12}
        color={warning ? danger() : colors(app).secondary}
      />
      <Text
        class="text-xs font-bold"
        style={{
          ...titleStyle,
          color: warning ? danger() : colors(app).secondary,
        }}
      >
        {name}
      </Text>
    </View>
  );
  const option = (
    text: string,
    run: () => void,
    selected?: () => boolean,
    seconds?: number,
  ) => (
    <Button
      testID={seconds === undefined ? undefined : "challengeChoice-" + seconds}
      accessibilityLabel={text === "关闭" ? "关闭" : undefined}
      class={"flex-1 rounded-md items-center justify-center" + feedback}
      selected={selected?.()}
      onMouseEnter={() => hovering.set(text)}
      onMouseLeave={() => hovering.set("")}
      onPress={() => {
        challenge.input();
        run();
      }}
      style={{
        height: 38.5,
        // Keep the five flex cells the same width when the border thins.
        borderWidth: seconds !== undefined && selected?.() ? 1 : 2,
        paddingHorizontal: seconds !== undefined && selected?.() ? 1 : 0,
        borderColor:
          seconds !== undefined
            ? selected?.()
              ? colors(app).danger.fill
              : colors(app).danger.fill + (dark() ? "66" : "59")
            : selected?.()
              ? accent()
              : hovering() === text
                ? colors(app).secondary
                : colors(app).inputBorder,
        backgroundColor:
          seconds !== undefined && selected?.()
            ? colors(app).danger.fill
            : seconds !== undefined && hovering() === text
              ? colors(app).danger.surface
              : colors(app).input,
      }}
    >
      <Text
        style={{
          ...titleStyle,
          fontSize: 13,
          fontWeight: seconds !== undefined && selected?.() ? 700 : 400,
          color:
            seconds !== undefined
              ? selected?.()
                ? colors(app).danger.inverse
                : colors(app).danger.ink
              : colors(app).ink,
        }}
      >
        {text === "关闭" ? "关" : text}
      </Text>
    </Button>
  );
  const toggle = (name: string, selected: () => boolean, run: () => void) => (
    <Button
      onPress={run}
      accessibilityLabel={name}
      selected={selected()}
      class={
        "rounded-md border border-[#a497876e] h-[50px] px-3 flex-row items-center justify-between hover:opacity-80 bg-[#fffefa] dark:bg-[#33312c]" +
        feedback
      }
    >
      <Text style={{ ...titleStyle, fontSize: 13, color: colors(app).ink }}>
        {name === "角色设定高亮" || name === "专注模式"
          ? selected()
            ? "已开启"
            : "已关闭"
          : name}
      </Text>
      <View
        class="w-10 h-5 rounded-full justify-center px-0.5"
        style={{
          alignItems: selected() ? "flex-end" : "flex-start",
          backgroundColor: selected() ? accent() : "#a69e93",
        }}
      >
        <View class="w-4 h-4 bg-white rounded-full" />
      </View>
    </Button>
  );
  return (
    <View class="absolute inset-0">
      <Button
        class="absolute inset-0"
        accessibilityLabel="关闭弹窗"
        onPress={p.close}
      />
      <View
        testID="writingPopover"
        class="absolute border border-[#9e928840] rounded-xl shadow-xl p-3"
        style={{
          top: anchor().y,
          left: left(),
          height: height(),
          width: width(),
          backgroundColor: colors(app).surface,
        }}
      >
        <Scroll testID="writingPrefScroll" class="flex-1">
          <View class="gap-5 p-4">
            <Button
              class="border-b border-[#8c806038] pb-2 -mb-1"
              accessibilityLabel="完成"
              onPress={p.close}
              style={{ minHeight: 29 }}
            >
              <Text
                class="text-sm font-bold"
                style={{
                  ...titleStyle,
                  color: colors(app).ink,
                  lineHeight: 20,
                }}
              >
                偏好设置
              </Text>
            </Button>
            <View class="gap-2">
              {label("沉浸音效", "music")}
              {[0, 2, 4].map((start) => (
                <View class="flex-row gap-2">
                  {typingSounds.slice(start, start + 2).map(({ label, tone }) =>
                    option(
                      label,
                      () => appearance.selectTone(tone),
                      () => prefs().tone === tone,
                    ),
                  )}
                </View>
              ))}
              {appearance.message() ? (
                <Text class="text-xs" style={{ color: danger() }}>
                  {appearance.message()}
                </Text>
              ) : null}
            </View>
            <View class="gap-2">
              {label("视觉特效", "wand")}
              {[0, 2, 4].map((start) => (
                <View class="flex-row gap-2">
                  {typingEffects
                    .slice(start, start + 2)
                    .map(({ label, value }) =>
                      option(
                        label,
                        () => paper.setTypingEffect(value),
                        () => prefs().typingEffect === value,
                      ),
                    )}
                </View>
              ))}
            </View>
            <View class="gap-2">
              {label("自爆测试 (停止打字触发)", "bomb", true)}
              <View class="flex-row gap-1">
                {[0, 10, 20, 60, 300].map((n) =>
                  option(
                    !n ? "关" : n < 60 ? n + "秒" : n / 60 + "分",
                    () => challenge.select(n),
                    () => challenge.duration() === n,
                    n,
                  ),
                )}
              </View>
            </View>
            <View class="gap-2">
              {label("打字机模式", "keyboard")}
              <View class="flex-row gap-1">
                {baselines.map((ratio) =>
                  option(
                    ratio ? ratio + "%" : "关闭",
                    () => paper.setBaseline(ratio),
                    () => prefs().typewriter === ratio,
                  ),
                )}
              </View>
            </View>
            <View class="gap-2">
              {label("专注模式", "eye")}
              {toggle(
                "专注模式",
                () => prefs().focusMode,
                () => paper.toggle("focusMode"),
              )}
            </View>
            <View class="gap-2">
              {label("角色设定高亮", "nib")}
              {toggle("角色设定高亮", m.enabled, m.toggle)}
              <Button
                testID="dismissedList"
                selected={hidden()}
                class={"flex-row items-center gap-2 h-7" + feedback}
                onPress={() => hidden.set(!hidden())}
              >
                <Text style={{ fontSize: 12, color: colors(app).secondary }}>
                  {hidden() ? "▾" : "▸"}
                </Text>
                <Text
                  class="flex-1 text-xs"
                  style={{ color: colors(app).secondary }}
                >
                  当前作品已取消的高亮
                </Text>
                <Text
                  class="text-xs px-1 rounded bg-[#97816c22]"
                  style={{ color: colors(app).secondary }}
                >
                  {m.dismissed().length}
                </Text>
              </Button>
              {hidden() ? (
                m.dismissed().length ? (
                  <View class="gap-2">
                    <View class="flex-row items-center">
                      <Text
                        class="flex-1 text-xs"
                        style={{ color: colors(app).secondary }}
                      >
                        仅影响当前作品
                      </Text>
                      <Button
                        class={
                          "px-2 py-1 border border-[#99816b62] rounded" +
                          feedback
                        }
                        onPress={() => m.restore()}
                      >
                        <Text class="text-xs" style={{ color: accent() }}>
                          全部恢复
                        </Text>
                      </Button>
                    </View>
                    {!m.enabled() ? (
                      <Text
                        class="text-xs"
                        style={{ color: colors(app).secondary }}
                      >
                        恢复后，开启上方开关即可显示高亮。
                      </Text>
                    ) : null}
                    <Each of={m.dismissed()} key={(name) => name}>
                      {(name) => (
                        <View class="flex-row items-center gap-2">
                          <Text
                            class="flex-1 text-xs line-clamp-1"
                            style={{ color: colors(app).ink }}
                          >
                            {name()}
                          </Text>
                          <Button
                            class={"p-1" + feedback}
                            accessibilityLabel={"恢复 " + name() + " 的高亮"}
                            onPress={() => m.restore(name())}
                          >
                            <Text class="text-xs" style={{ color: accent() }}>
                              恢复
                            </Text>
                          </Button>
                        </View>
                      )}
                    </Each>
                  </View>
                ) : (
                  <Text
                    class="text-xs"
                    style={{ color: colors(app).secondary }}
                  >
                    当前作品没有已取消的高亮。
                  </Text>
                )
              ) : null}
            </View>
            <View class="gap-2">
              {label("纸张与光标", "sliders")}
              <View class="flex-row gap-2">
                {option(
                  "网格线",
                  () => paper.toggle("grid"),
                  () => prefs().grid,
                )}
                {option(
                  "光标提示",
                  () => paper.toggle("pulse"),
                  () => prefs().pulse,
                )}
              </View>
              <View class="flex-row gap-2">
                {option("主题配色", p.palette)}
                {option("个性换肤", p.skins)}
                {option(app.screen.active() ? "退出全屏" : "全屏", () => {
                  p.close();
                  app.screen.toggle();
                })}
              </View>
            </View>
            <View class="gap-2">
              {label("写作辅助", "nib")}
              {toggle("快捷润色", () => prefs().quickPolish, appearance.polish)}
              <View class="flex-row gap-2">
                {option(
                  "含标点",
                  () => appearance.countMode("all"),
                  () => prefs().wordCountMode === "all" && !prefs().spaces,
                )}
                {option(
                  "不含标点",
                  () => appearance.countMode("text"),
                  () => prefs().wordCountMode === "text",
                )}
              </View>
              {toggle(
                "统计空白",
                () => prefs().wordCountMode === "all" && prefs().spaces,
                appearance.countSpaces,
              )}
            </View>
          </View>
        </Scroll>
      </View>
    </View>
  );
}
