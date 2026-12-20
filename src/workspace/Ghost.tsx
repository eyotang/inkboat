import { Text, View, cleanup, keymap } from "nsh";
import type { ApplicationState } from "../state/application";
import { dark } from "../ui/Action";
export function Ghost(p: {
  app: ApplicationState;
  move: (offset: number) => void;
}) {
  const state = p.app.copilot;
  const view = state.ghost()!;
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
  return (
    <View
      testID="inlineGhost"
      style={{
        position: "absolute",
        pointerEvents: "none",
        overflow: "hidden",
        left: view.x,
        top: view.y,
        width: view.width,
        height: view.height,
      }}
    >
      <Text
        style={{
          fontFamily: p.app.fonts.family() || undefined,
          fontSize: p.app.desk.prefs().fontSize,
          lineHeight: p.app.desk.prefs().lineHeight,
          color: dark() ? "#9cbdb6" : "#627b77",
        }}
      >
        {view.text}
      </Text>
    </View>
  );
}
