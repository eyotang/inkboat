import {
  createAnimatedValue,
  effect,
  reduceMotion,
  View,
  type ViewProps,
  type ViewStyle,
} from "nsh";
import { Dialog, type DialogProps } from "nsh/base";

// Keep the final layout fixed. Only the card moves, never its backdrop.
export function useTopEntry(active: () => boolean = () => true) {
  const progress = createAnimatedValue(1);
  effect(() => {
    if (!active() || reduceMotion()) return;
    progress.set(0);
    void progress.timing(1, { duration: 180, easing: "easeOut" });
    return () => progress.set(1);
  });
  return {
    opacity: progress,
    transform: [
      {
        translateY: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [-56, 0],
        }),
      },
    ],
  } satisfies ViewStyle;
}

export function TopDialog(p: DialogProps & { prompt?: boolean }) {
  const prompt = () => p.prompt !== false;
  const entry = useTopEntry(() => prompt() && p.open !== false);
  return (
    <Dialog
      {...p}
      animation={prompt() ? "none" : p.animation}
      role={prompt() ? "alertdialog" : p.role}
      style={
        prompt()
          ? [
              p.style,
              {
                marginHorizontal: "auto",
                marginTop: 16,
                marginBottom: "auto",
                ...entry,
              },
            ]
          : p.style
      }
    />
  );
}

export function TopCard(p: ViewProps) {
  const entry = useTopEntry();
  return (
    <View {...p} style={[p.style, { marginTop: 16, ...entry }]}>
      {p.children}
    </View>
  );
}
