import { useTopEntry } from "../ui/TopPrompt";
import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { dark } from "../ui/Action";
import { colors } from "./Skin";

export function DeskNotice(p: {
  app: ApplicationState;
  testID: string;
  message: string;
  success?: boolean;
  warning?: boolean;
}) {
  const entry = useTopEntry();
  const tone = () =>
    p.warning
      ? dark()
        ? { ink: "#e9b668", background: "#3b3326" }
        : { ink: "#e6a23c", background: "#fdf6ec" }
      : colors(p.app)[p.success ? "success" : "info"];
  return (
    <View
      testID={p.testID}
      class="max-w-full min-h-10 py-2 flex-row items-center gap-2 rounded-lg border px-4"
      style={{
        ...entry,
        pointerEvents: "none",
        ...(p.warning ? { paddingHorizontal: 19 } : {}),
        backgroundColor: tone().background,
        borderColor: dark() ? "#ffffff" : tone().ink + "59",
      }}
    >
      <Glyph
        name={
          p.success
            ? "circleCheck"
            : p.warning
              ? "circleExclamation"
              : "circleInfo"
        }
        size={14}
        color={tone().ink}
      />
      <Text
        role="status"
        class="text-sm shrink"
        style={{ color: tone().ink, lineHeight: 20 }}
      >
        {p.message}
      </Text>
    </View>
  );
}
