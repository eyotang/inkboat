import type { ApplicationState } from "../state/application";
import { View, Image, Canvas, Text, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import type { DraftRef } from "./RichDraft";
import { gridRows } from "../core/paperLayout";
import { colors } from "./Skin";

const rulers = [
  ["none", "无"],
  ["solid", "实线"],
  ["dashed", "虚线"],
] as const;
export function RulerStyle(p: { app: ApplicationState }) {
  const { desk, paper } = p.app;
  const theme = () => colors(p.app);
  return (
    <View class="gap-3 border-t border-[#998e783b]">
      <Text style={{ fontSize: 13, color: theme().secondary }}>网格线</Text>
      <View class="flex-row gap-4">
        {rulers.map(([style, name]) => {
          const selected = () => desk.prefs().rulerStyle === style;
          return (
            <Button
              class={"items-center gap-1.5 hover:opacity-80" + feedback}
              testID={"ruler-" + style}
              selected={selected()}
              onPress={() => paper.setRulerStyle(style)}
            >
              <View
                class="w-[60px] h-[38px] rounded-md overflow-hidden"
                style={{
                  borderWidth: selected() ? 2 : 1,
                  borderColor: selected()
                    ? theme().accent
                    : theme().secondary + "40",
                  backgroundColor: dark() ? "#33312c" : "#fffefa",
                }}
              >
                <Canvas
                  class="flex-1"
                  draw={(cx, { width, height }) => {
                    cx.strokeStyle =
                      theme().secondary + (style === "none" ? "66" : "ff");
                    cx.lineWidth = style === "dashed" ? 2 : 1;
                    if (style === "dashed") cx.setLineDash([4, 2]);
                    cx.beginPath();
                    if (style === "none") {
                      cx.moveTo(0, height);
                      cx.lineTo(width, 0);
                    } else {
                      cx.moveTo(0.1 * width, height / 2);
                      cx.lineTo(0.9 * width, height / 2);
                    }
                    cx.stroke();
                  }}
                />
              </View>
              <Text style={{ fontSize: 12, color: theme().secondary }}>
                {name}
              </Text>
            </Button>
          );
        })}
      </View>
    </View>
  );
}
export function Paper(p: {
  app: ApplicationState;
  bodyTop: () => number;
  draft: () => DraftRef | undefined;
}) {
  const prefs = p.app.desk.prefs;
  const layout = signal(0);
  const width = signal(0);
  effect(() => {
    if (!prefs().grid || Number.isInteger(p.app.desk.lineHeight())) return;
    width();
    p.app.fonts.family();
    p.app.session.c().body;
    const frame = requestAnimationFrame(() => layout.update((n) => n + 1));
    return () => cancelAnimationFrame(frame);
  });
  return (
    <View
      class="absolute inset-0 overflow-hidden"
      style={{ pointerEvents: "none" }}
    >
      {prefs().paper &&
      (prefs().skin !== "自定义背景" || p.app.skin.image()) ? (
        <Image
          testID="paperImage"
          class="absolute inset-0"
          style={{ opacity: 0.14, objectFit: "cover" }}
          src={prefs().paper}
        />
      ) : null}
      {prefs().grid ? (
        <Canvas
          testID="paperGrid"
          onLayout={(e) => width.set(e.bounds.size.width)}
          class="absolute inset-0"
          draw={(cx, { width, height }) => {
            const step = p.app.desk.lineHeight();
            if (!Number.isFinite(step) || step <= 0) return;
            cx.strokeStyle = colors(p.app).ink + "4d";
            cx.lineWidth = 1;
            cx.setLineDash(prefs().rulerStyle === "dashed" ? [6, 6] : []);
            cx.beginPath();
            layout();
            const anchor = Number.isInteger(step)
              ? undefined
              : p.draft()?.paragraphTop;
            for (const y of gridRows(
              step,
              p.bodyTop(),
              p.app.paper.scrollY(),
              height,
              anchor,
            )) {
              cx.moveTo(0, y);
              cx.lineTo(width, y);
            }
            cx.stroke();
          }}
        />
      ) : null}
    </View>
  );
}
export function Pulse(p: { app: ApplicationState }) {
  const g = p.app.paper.glow;
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
      {g() && p.app.desk.prefs().pulse ? (
        <View
          testID="caretPulse"
          style={{
            pointerEvents: "none",
            position: "absolute",
            left: g()!.x - 3,
            top: g()!.y,
            width: 8,
            height: g()!.height,
            backgroundColor: "#3fa79750",
          }}
        />
      ) : null}
    </View>
  );
}
