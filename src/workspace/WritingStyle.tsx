import { Canvas, type ViewRef } from "nsh";
import type { ApplicationState } from "../state/application";
import { dark } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";

export type WritingIcon = IconName | "notebook";

// The compact toolbar suppresses the labels. Anchor to the actual button
// rather than assuming a fixed text width or a particular directory width.
type Anchor = "背景" | "字体" | "偏好" | "AI 补全设置";
const anchors = new WeakMap<
  ApplicationState,
  Partial<Record<Anchor, ViewRef>>
>();
export function writingAnchor(
  app: ApplicationState,
  name: Anchor,
  ref?: ViewRef,
) {
  if (ref) anchors.set(app, { ...anchors.get(app), [name]: ref });
  return anchors.get(app)?.[name];
}

export function WritingGlyph(p: {
  name: WritingIcon;
  size: number;
  color: string;
}) {
  if (p.name !== "notebook")
    return <Glyph name={p.name} size={p.size} color={p.color} />;
  return (
    <Canvas
      style={{ width: p.size, height: p.size }}
      draw={(cx) => {
        cx.scale(p.size / 20, p.size / 20);
        cx.lineWidth = 1.3;
        cx.strokeStyle = p.color;
        cx.strokeRect(4, 2, 14, 16);
        cx.beginPath();
        cx.moveTo(14, 2);
        cx.lineTo(14, 18);
        for (const y of [5, 10, 15]) {
          cx.moveTo(2, y);
          cx.lineTo(6, y);
        }
        cx.stroke();
      }}
    />
  );
}

// Source themes.scss uses a fading wash for the current chapter and tool.
export function writingSelection(app: ApplicationState) {
  const tint = dark()
    ? "#3a2922"
    : { new: "#f1e3df", yellow: "#f0dccb", green: "#e2e8dd" }[
        app.desk.prefs().paperTone
      ];
  return "linear-gradient(90deg, " + tint + ", " + tint + "00)";
}
