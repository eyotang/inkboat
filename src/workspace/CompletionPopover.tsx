import { codeOnly } from "../core/modelProfiles";
import { interfaceFont } from "../ui/typography";
import { View, Text, Scroll, signal, windowSize, platform } from "nsh";
import { Button } from "nsh/base";
import { launch } from "../state/commands";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";
import { isRemote } from "../core/providers";

export function CompletionPopover(p: {
  app: ApplicationState;
  anchor: { x: number; width: number; bottom: number } | null;
  close(): void;
}) {
  const app = p.app,
    { completion, copilot, models } = app;
  const open = signal(false);
  const palette = () => colors(app);
  const text = (fontSize = 13, main = false) => ({
    fontSize,
    fontFamily: interfaceFont,
    color: main ? palette().ink : palette().secondary,
  });
  const selected = () => copilot.chapterModel() || completion.override();
  const automatic = () => copilot.enabled() || completion.enabled();
  const name = (code: string) =>
    codeOnly(code) || "未设置";
  const label = (code: string) =>
    code ? name(code) : "跟随默认 · " + name(completion.base());
  const tip = () =>
    completion.error() ||
    (completion.override() && !completion.selected()
      ? "所选模型已停用或移除"
      : isRemote(completion.selected())
        ? "云端仅支持手动触发，发送前需核对"
        : "");
  const x = () =>
    Math.max(
      12,
      Math.min(
        windowSize().width - 292,
        p.anchor?.x ?? windowSize().width - 640,
      ),
    );
  const bottom = () =>
    p.anchor ? windowSize().height - p.anchor.bottom + 34 : 40;
  const tag = (title: string) => (
    <View
      class="px-2 h-[19px] justify-center rounded-full"
      style={{
        backgroundColor: title === "默认" ? "#eef9cb" : palette().accent + "26",
      }}
    >
      <Text
        style={{
          fontSize: 11,
          color: title === "默认" ? "#415624" : palette().accent,
        }}
      >
        {title}
      </Text>
    </View>
  );
  function choose(code: string) {
    if (!app.closing.flush()) return;
    copilot.cancel();
    if (copilot.enabled()) copilot.toggle();
    completion.override.set(code);
    open.set(false);
  }
  function option(code: string) {
    const active = () => selected() === code;
    const enabled = () => !code || models.profiles.enabled(code);
    return (
      <Button
        class="rounded-lg flex-row items-center px-3 hover:bg-[#9a87601a]"
        accessibilityLabel={code ? "补全模型 · " + code : "跟随默认"}
        selected={active()}
        disabled={!enabled()}
        onPress={() => choose(code)}
        style={{
          height: 59,
          backgroundColor: active() ? palette().accent + "19" : undefined,
          opacity: enabled() ? 1 : 0.55,
        }}
      >
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-2">
            <Text
              class="shrink"
              style={{ ...text(13, true), numberOfLines: 1 }}
            >
              {label(code)}
            </Text>
            {!code ? tag("默认") : null}
            {active() ? tag("当前") : null}
          </View>
          <Text style={{ ...text(12), numberOfLines: 1 }}>
            {!code
              ? "使用「AI 模型」页设置的默认模型"
              : !enabled()
                ? "已禁用"
                : code}
          </Text>
        </View>
        {active() ? (
          <Glyph name="circleCheck" color={palette().accent} size={14} />
        ) : null}
      </Button>
    );
  }
  return (
    <View class="absolute inset-0">
      <Button
        class="absolute inset-0"
        accessibilityLabel="关闭弹窗"
        onPress={p.close}
      />
      <View
        testID="writingPopover"
        class="absolute border rounded-2xl shadow-xl"
        style={{
          left: x(),
          bottom: bottom(),
          width: 280,
          padding: 16,
          gap: 12,
          borderColor: palette().divider,
          backgroundColor: palette().surface,
        }}
      >
        <View class="flex-row items-center" style={{ height: 18 }}>
          <Text class="flex-1" style={{ ...text(13, true), fontWeight: 600 }}>
            AI 补全设置
          </Text>
          <Text style={text(11)}>让自动补全更懂你</Text>
        </View>
        <Button
          class="flex-row items-center h-6"
          accessibilityLabel="自动补全"
          testID="completionToggle"
          selected={automatic()}
          disabled={
            !completion.loaded() ||
            app.closing.composing() ||
            app.workflow.actionLocked()
          }
          onPress={() => {
            if (!app.closing.flush()) return;
            const next = !automatic();
            if (copilot.enabled()) copilot.toggle();
            copilot.cancel();
            completion.set(next);
          }}
        >
          <Text class="flex-1" style={text()}>
            自动补全
          </Text>
          <View
            testID="completionSwitch"
            class="rounded-full justify-center"
            style={{
              width: 30,
              height: 16,
              paddingHorizontal: 2,
              backgroundColor: automatic() ? palette().accent : "#a29d94",
            }}
          >
            <View
              class="rounded-full bg-white w-3 h-3"
              style={{ alignSelf: automatic() ? "flex-end" : "flex-start" }}
            />
          </View>
        </Button>
        <View class="h-px" style={{ backgroundColor: palette().divider }} />
        <View class="gap-2">
          <Text style={{ ...text(), height: 18 }}>选择模型</Text>
          <Button
            class="rounded-lg flex-row items-center px-3 gap-2 border hover:bg-[#96846c12]"
            testID="completionModel"
            accessibilityLabel="选择模型"
            selected={open()}
            onPress={() => open.set(!open())}
            style={{
              height: 34,
              backgroundColor: palette().paper,
              borderColor: open()
                ? palette().accent
                : palette().secondary + "65",
            }}
          >
            <Text
              class="shrink"
              style={{ ...text(13, true), numberOfLines: 1 }}
            >
              {label(selected())}
            </Text>
            {!selected() ? tag("默认") : null}
            <View class="flex-1" />
            <View
              style={{ transform: [{ rotate: open() ? "180deg" : "0deg" }] }}
            >
              <Glyph name="angleDown" size={11} color={palette().secondary} />
            </View>
          </Button>
        </View>
        {tip() ? <Text style={text(12)}>{tip()}</Text> : null}
        <View class="flex-row gap-2 items-center" style={{ height: 21 }}>
          <Text style={text(12)}>快捷键触发</Text>
          <View class="rounded-md px-1.5 py-0.5 bg-[#98897418]">
            <Text style={{ ...text(12, true), fontFamily: "Menlo" }}>
              {platform.os === "macos" ? "Cmd + /" : "Alt + /"}
            </Text>
          </View>
        </View>
        <View
          class="absolute w-2.5 h-2.5 border-r border-b"
          style={{
            left: Math.max(
              9,
              Math.min(
                257,
                (p.anchor?.x ?? x()) - x() + (p.anchor?.width ?? 123) / 2 - 6,
              ),
            ),
            bottom: -6,
            backgroundColor: palette().surface,
            borderColor: palette().divider,
            transform: [{ rotate: "45deg" }],
          }}
        />
      </View>
      {open() ? (
        <View class="absolute inset-0">
          <Button
            class="absolute inset-0"
            accessibilityLabel="收起补全模型"
            onPress={() => open.set(false)}
          />
          <View
            testID="completionOptions"
            class="absolute border rounded-xl shadow-lg"
            style={{
              width: 340,
              padding: 6,
              left: Math.min(x() + 17, windowSize().width - 352),
              bottom: bottom() + 91 + (tip() ? 29 : 0),
              backgroundColor: palette().surface,
              borderColor: palette().divider,
            }}
          >
            <Scroll
              style={{
                height: Math.min(
                  59 * (1 + models.profiles.options().length),
                  windowSize().height - 265,
                  295,
                ),
              }}
            >
              {option("")}
              {models.profiles.options().map((row) => option(row.code))}
            </Scroll>
            <View
              class="h-px my-1"
              style={{ backgroundColor: palette().divider }}
            />
            <Button
              class="h-8 px-3 flex-row gap-2 items-center rounded-lg hover:bg-[#96846c15]"
              accessibilityLabel="修改默认模型"
              onPress={() => {
                p.close();
                launch(app, "模型管理", true);
              }}
            >
              <Glyph name="sliders" size={12} color={palette().accent} />
              <Text style={{ fontSize: 13, color: palette().accent }}>
                修改默认模型
              </Text>
              <View class="flex-1" />
              <Glyph name="arrowRight" size={12} color={palette().accent} />
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}
