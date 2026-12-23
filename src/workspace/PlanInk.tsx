import { interfaceFont } from "../ui/typography";
import { Canvas, View, Text } from "nsh";
import ring from "../../assets/desk/ink-ring-mask.webp";
import brush from "../../assets/desk/footer-brush-divider.webp";
import paper from "../../assets/desk/rice-paper-texture.webp";
import type { ApplicationState } from "../state/application";
import { formatWords } from "../core/writingPlan";
import { dark } from "../ui/Action";
import { colors } from "./Skin";

type Props = { app: ApplicationState };
const serif = interfaceFont;

export function PlanPaper() {
  return (
    <Canvas
      class="absolute inset-0"
      style={{ pointerEvents: "none", opacity: dark() ? 0.1 : 0.3 }}
      draw={(cx) => {
        for (let x = 0; x < 340; x += 256)
          for (let y = 0; y < 620; y += 256)
            cx.drawImage(paper, x, y, 256, 256);
      }}
    />
  );
}
export function PlanInk(p: Props) {
  const app = p.app;
  const plan = app.writingPlan.progress;
  const tone = () => colors(app);
  const achievement = () => (dark() ? "#ffb39b" : tone().accent);
  return (
    <View
      class="items-center justify-center gap-0.5"
      style={{ width: 232, height: 232 }}
      testID="writingPlanRing"
    >
      <Canvas
        class="absolute inset-0"
        style={{ pointerEvents: "none" }}
        draw={(cx) => {
          const { tip, achieved, degrees } = plan();
          const color = tone().ink;
          const ink = dark() ? color + "d9" : color;
          const faint = color + (dark() ? "33" : "3d");
          // The brush texture is a transparent mask. Use the same angle for the
          // pigment and its leading dot, starting at six o'clock and going clockwise.
          cx.save();
          cx.drawImage(ring, 0, 0, 232, 232);
          cx.globalCompositeOperation = "source-in";
          if (!degrees || achieved) cx.fillStyle = achieved ? ink : faint;
          else {
            const gradient = cx.createConicGradient(Math.PI / 2, 116, 116);
            const arc = degrees / 360,
              feather = Math.min(9 / 360, arc / 2);
            gradient.addColorStop(0, faint);
            gradient.addColorStop(feather, ink);
            gradient.addColorStop(arc - feather, ink);
            gradient.addColorStop(arc, faint);
            gradient.addColorStop(1, faint);
            cx.fillStyle = gradient;
          }
          cx.fillRect(0, 0, 232, 232);
          cx.restore();
          if (tip) {
            const halo = cx.createRadialGradient(
              tip.x,
              tip.y,
              0,
              tip.x,
              tip.y,
              8,
            );
            halo.addColorStop(0, color);
            halo.addColorStop(0.5, color);
            halo.addColorStop(0.66, tone().surface + "fa");
            halo.addColorStop(1, tone().surface + "00");
            cx.fillStyle = halo;
            cx.beginPath();
            cx.arc(tip.x, tip.y, 8, 0, 2 * Math.PI);
            cx.fill();
          }
        }}
      />
      <Text
        testID="writingPlanToday"
        style={{
          fontFamily: serif,
          color: dark() ? achievement() : tone().ink,
          fontSize: plan().written >= 10000 ? 34 : 48,
          lineHeight: plan().written >= 10000 ? 38 : 53,
          fontWeight: 600,
        }}
      >
        {plan().available ? formatWords(plan().written) : "—"}
      </Text>
      <Text
        style={{
          fontFamily: serif,
          color: tone().secondary,
          fontSize: 13,
          letterSpacing: 2.6,
        }}
      >
        今日已写
      </Text>
      {plan().achieved ? (
        <View
          testID="writingPlanSeal"
          class="mt-1.5 h-[26px] px-2.5 border rounded justify-center"
          style={{
            backgroundColor: achievement() + "14",
            borderColor: achievement(),
          }}
        >
          <Text
            style={{
              fontFamily: serif,
              fontSize: 14,
              fontWeight: 600,
              letterSpacing: 4.2,
              color: achievement(),
            }}
          >
            已达成
          </Text>
        </View>
      ) : plan().available && plan().target > 0 ? (
        <Text
          class="mt-1.5"
          style={{
            fontFamily: serif,
            fontSize: 12,
            letterSpacing: 1,
            color: tone().secondary,
          }}
        >
          已完成 {plan().raw}%
        </Text>
      ) : null}
    </View>
  );
}
export function PlanFooter(p: Props) {
  const app = p.app;
  const parts = () => app.writingPlan.progress().footer;
  const style = () => ({
    fontFamily: serif,
    fontSize: 14,
    letterSpacing: 0.84,
    color: colors(app).ink,
  });
  const accent = () => (dark() ? "#ffb39b" : colors(app).accent);
  return (
    <View class="items-center gap-0.5">
      <View
        class="flex-row items-center"
        style={{ height: parts()[1] ? 24 : 20 }}
        testID="writingPlanFooter"
        accessibilityLabel={parts().join("")}
      >
        <Text style={style()}>{parts()[0]}</Text>
        {parts()[1] ? (
          <Text
            class="mx-0.5"
            style={{
              ...style(),
              fontWeight: 700,
              fontSize: 17,
              color: accent(),
            }}
          >
            {parts()[1]}
          </Text>
        ) : null}
        <Text style={style()}>{parts()[2]}</Text>
      </View>
      <Canvas
        style={{ width: 260, height: 26, pointerEvents: "none" }}
        draw={(cx) => {
          const w = (26 * 1024) / 115;
          const gradient = cx.createLinearGradient(0, 0, 260, 0);
          gradient.addColorStop(0, colors(app).ink + "b8");
          gradient.addColorStop(1, accent());
          cx.drawImage(brush, (260 - w) / 2, 0, w, 26);
          cx.globalCompositeOperation = "source-in";
          cx.fillStyle = gradient;
          cx.fillRect(0, 0, 260, 26);
        }}
      />
    </View>
  );
}
