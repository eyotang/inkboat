import { Scroll, Text, View, cleanup, keymap } from "nsh";
import type { ApplicationState } from "../state/application";
import type { completionLayout } from "../core/copilot";
import { colors } from "./Skin";
export function Ghost(p: {
  app: ApplicationState;
  move: (offset: number) => void;
}) {
  const state = p.app.copilot;
  const view = state.ghost()!;
  const flow =
    "first" in view
      ? (view as NonNullable<ReturnType<typeof completionLayout>>)
      : null;
  const theme = () => colors(p.app);
  const size = p.app.desk.prefs().fontSize;
  const style = (height: number) => ({
    fontFamily: p.app.fonts.family() || undefined,
    fontSize: size,
    lineHeight: height,
    letterSpacing: size * 0.05,
    fontStyle: "italic" as const,
    color: theme().secondary + "99",
  });
  cleanup(
    keymap.bind(
      {
        tab: () => {
          const at = state.accept();
          if (at !== undefined) p.move(at);
        },
        escape: state.cancel,
      },
      { when: "always", overFocused: true },
    ),
  );
  if (flow?.scroll)
    return (
      <View
        testID="inlineGhost"
        class="absolute p-2 gap-1 border rounded-lg shadow"
        style={{
          left: 0,
          top: flow.y,
          width: flow.width,
          height: flow.height,
          backgroundColor: theme().surface,
          borderColor: theme().divider,
        }}
      >
        <Text class="text-xs" style={{ color: theme().secondary }}>
          Tab 采纳 · Esc 放弃
        </Text>
        <Scroll class="flex-1">
          <Text allowFontScaling={false} style={style(flow.stride)}>
            {flow.text}
          </Text>
        </Scroll>
      </View>
    );
  return (
    <>
      <View
        testID="inlineGhost"
        class="absolute"
        style={{
          pointerEvents: "none",
          left: view.x,
          top: view.y,
          width: view.width,
          height: view.height,
        }}
      >
        <Text allowFontScaling={false} style={style(view.height)}>
          {flow ? flow.first : view.text}
        </Text>
      </View>
      {flow?.rest ? (
        <View
          class="absolute"
          style={{
            pointerEvents: "none",
            left: 0,
            top: view.y + flow.stride,
            width: state.frame().width,
          }}
        >
          <Text allowFontScaling={false} style={style(flow.stride)}>
            {flow.rest}
          </Text>
        </View>
      ) : null}
      {flow && view.y >= 34 ? (
        <View
          testID="ghostHint"
          class="absolute flex-row items-center gap-1.5 px-2 border rounded shadow"
          style={{
            pointerEvents: "none",
            top: view.y - 33,
            left: Math.max(0, Math.min(view.x, state.frame().width - 81)),
            height: 27,
            backgroundColor: theme().surface,
            borderColor: theme().divider,
          }}
        >
          <View
            class="border rounded px-1"
            style={{ borderColor: theme().divider }}
          >
            <Text
              style={{ fontSize: 11, color: theme().ink, fontFamily: "Menlo" }}
            >
              Tab
            </Text>
          </View>
          <Text style={{ color: theme().ink, fontSize: 12 }}>采纳</Text>
        </View>
      ) : null}
    </>
  );
}
