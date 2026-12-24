import { codeOnly } from "../core/modelProfiles";
import { interfaceLabel } from "../core/modelProfiles";
import { interfaceFont } from "../ui/typography";
import { Overlay, Scroll, Text, View, type ViewRef, windowSize } from "nsh";
import { Button, Tooltip } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

export function MiaobiModel(p: {
  app: ApplicationState;
  open: () => boolean;
  toggle: () => void;
  close: () => void;
}) {
  const { app } = p,
    { profiles, slots } = app.models,
    m = app.miaobi;
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const rows = () =>
    profiles.options().filter((r) => r.enabled && !profiles.locked());
  const name = (code: string) => {
    return codeOnly(code) || "未设置";
  };
  const follow = () => "跟随默认 · " + name(slots.resolve("text_assist"));
  const label = () =>
    m.override() ? "本次使用 · " + name(m.override()) : follow();
  const tag = (custom: boolean) => (
    <Text
      class={
        "rounded-full text-[10px] px-1 " +
        (custom
          ? "text-[#8d602d] bg-[#e7ad5233] dark:text-[#ffc886]"
          : "text-[#577731] bg-[#d3efab80] dark:text-[#d2efab]")
      }
    >
      {custom ? "自定义" : "默认"}
    </Text>
  );
  let anchor: ViewRef | undefined;
  function option(code: string, title: string, detail: string, index: number) {
    const selected = () => m.override() === code;
    return (
      <Button
        testID={"miaobiOption-" + index}
        class={
          "h-[54px] rounded-lg px-2 flex-row items-center gap-1 hover:bg-[#ac82541a]" +
          feedback
        }
        style={{
          backgroundColor: selected() ? theme().accent + "18" : undefined,
        }}
        onPress={() => {
          m.override.set(code);
          p.close();
        }}
      >
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-1">
            <Text
              class="text-xs line-clamp-1"
              style={{ flexShrink: 1, color: theme().ink }}
            >
              {title}
            </Text>
            {tag(!!code)}
            {selected() ? (
              <Text class="text-[10px]" style={{ color: theme().accent }}>
                当前
              </Text>
            ) : null}
          </View>
          <Text class="text-[11px]" style={{ color: theme().secondary }}>
            {detail}
          </Text>
        </View>
        {selected() ? (
          <Glyph name="check" size={14} color={theme().accent} />
        ) : null}
      </Button>
    );
  }
  return (
    <View
      testID="miaobiModelAnchor"
      ref={(r) => {
        anchor = r;
      }}
      class="mr-auto"
      style={{
        width: app.writingPanels.expandedChat() ? 230 : 150,
        flexShrink: 1,
      }}
    >
      <Button
        accessibilityLabel="妙笔临时模型"
        tooltip={<Tooltip>{label()}</Tooltip>}
        disabled={m.busy()}
        onPress={() => {
          if (!p.open()) void profiles.reload();
          p.toggle();
        }}
        class={
          "flex-row items-center h-7 rounded-md px-1.5 border gap-1 hover:bg-[#ac82541a]" +
          feedback
        }
        style={{ borderColor: theme().divider }}
      >
        <Text
          testID="miaobiModelLabel"
          class="flex-1 text-[11px] line-clamp-1"
          style={{ color: theme().secondary, fontFamily: interfaceFont }}
        >
          {(m.override() ? "本次使用 · " : "跟随默认 · ") +
            name(m.model())}
        </Text>
        {app.writingPanels.expandedChat() || !m.model()
          ? tag(!!m.override())
          : null}
        <Glyph name="angleDown" size={10} color={theme().secondary} />
      </Button>
      {p.open() && anchor ? (
        <Overlay
          anchor={anchor}
          placement="top"
          align="end"
          offset={8}
          margin={6}
          onCancel={p.close}
          onPressOutside={p.close}
        >
          <View
            testID="miaobiModelPicker"
            class="border rounded-xl p-1.5 shadow-md"
            style={{
              backgroundColor: theme().surface,
              borderColor: theme().divider,
              width: 304,
            }}
          >
            <Scroll
              style={{
                height: Math.min(
                  54 * (rows().length + 1),
                  270,
                  windowSize().height * 0.45,
                ),
              }}
            >
              {option("", follow(), "使用「AI 模型」页设置的默认模型", 0)}
              {rows().map((r, i) =>
                option(
                  r.code,
                  name(r.code),
                  interfaceLabel(r.code) +
                    (r.parameters.context
                      ? " · " +
                        Math.round(r.parameters.context / 1000) +
                        "K 上下文"
                      : ""),
                  i + 1,
                ),
              )}
            </Scroll>
            <Button
              class={
                "flex-row items-center border-t h-9 gap-2 px-2 hover:bg-[#ac82541a]" +
                feedback
              }
              style={{ borderColor: theme().divider }}
              onPress={() => {
                p.close();
                launch(app, "模型管理", true);
              }}
            >
              <Glyph name="gear" size={13} color={theme().secondary} />
              <Text class="text-xs flex-1" style={{ color: theme().ink }}>
                修改默认模型
              </Text>
              <Glyph name="angleRight" size={12} color={theme().secondary} />
            </Button>
          </View>
        </Overlay>
      ) : null}
    </View>
  );
}
