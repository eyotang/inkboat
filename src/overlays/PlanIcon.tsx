import { dark } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
const planGlyphs = {
  target: "target",
  bulb: "bulb",
  save: "save",
  add: "plus",
  down: "down",
  next: "right",
  back: "left",
  close: "close",
  minimize: "minimize",
  magic: "wand",
  pen: "write",
  check: "check",
  dice: "dice",
} as const;
export type PlanIconName = keyof typeof planGlyphs;
export function PlanIcon(p: {
  name: PlanIconName;
  size?: number;
  color?: string;
}) {
  return (
    <Glyph
      name={planGlyphs[p.name]}
      color={p.color ?? (dark() ? "#ffb8a2" : "#8b3023")}
      size={p.size ?? 19}
    />
  );
}
