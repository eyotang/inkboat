import type { AnimatedNode, CanvasRenderingContext2D } from "nsh";
import type { TypingBurst } from "../core/typingBurst";

export const anchorX = 80,
  anchorY = 124;
const circle = 2 * Math.PI;
// Radial samples every 1.5 pt of the original 24 pt clipped gradient
// convolved with a 3 pt Gaussian. No offscreen rasterization per keystroke.
const mist = [
  "#2f2f2fa4",
  "#2f2f2fa0",
  "#31313194",
  "#34343483",
  "#3939396f",
  "#3e3e3e58",
  "#45454542",
  "#4b4b4b2e",
  "#5151511c",
  "#5656560f",
  "#5a5a5a07",
  "#5d5d5d03",
  "#5f5f5f01",
  "#61616100",
  "#63636300",
];
function progress(elapsed: AnimatedNode, duration: number, ripple = false) {
  return elapsed.interpolate({
    inputRange: [0, duration],
    outputRange: [0, 1],
    easing: ripple ? [0.215, 0.61, 0.355, 1] : [0, 0, 0.58, 1],
  });
}
// The text and its shadow fade together after compositing.
export function burstStyle(kind: TypingBurst["kind"], elapsed: AnimatedNode) {
  if (kind === "fire") return { filter: "blur(1px)" };
  if (kind === "cheer")
    return {
      opacity: progress(elapsed, 1000).interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0, 1, 0],
      }),
    };
  return {};
}

export function paintBurst(
  cx: CanvasRenderingContext2D,
  elapsed: AnimatedNode,
  burst: TypingBurst,
) {
  const pop = (t: AnimatedNode, a: number, b: number, c: number) =>
    t.interpolate({
      inputRange: [0, 0.2, 1],
      outputRange: [a, b, c],
    });
  cx.translate(anchorX, anchorY);
  if (burst.kind === "fire") {
    cx.globalCompositeOperation = "screen";
    for (const f of burst.flames) {
      const t = progress(elapsed, f.duration);
      const w = f.width / 2,
        h = f.height / 2;
      cx.save();
      cx.globalAlpha = pop(t, 0, 0.9, 0);
      cx.translate(
        pop(t, 0, 0.2 * f.sway, f.sway).add(f.x + w),
        pop(t, 0, -10, -f.rise).add(f.y + h),
      );
      cx.rotate(pop(t, 45, 45, 45 + f.sway).mul(Math.PI / 180));
      const scale = pop(t, 0.5, 1.2, 0);
      cx.scale(scale, scale);
      const glow = cx.createRadialGradient(0, 0, 0, 0, 0, Math.hypot(w, h));
      glow.addColorStop(0, "#fbbf24");
      glow.addColorStop(0.8, "#ef4444");
      glow.addColorStop(1, "#ef4444");
      cx.fillStyle = glow;
      // CSS border-radius: 0 50% 50% 50%. Leave the top left corner sharp.
      const k = 0.5522847498;
      cx.beginPath();
      cx.moveTo(-w, -h);
      cx.lineTo(0, -h);
      cx.bezierCurveTo(k * w, -h, w, -k * h, w, 0);
      cx.bezierCurveTo(w, k * h, k * w, h, 0, h);
      cx.bezierCurveTo(-k * w, h, -w, k * h, -w, 0);
      cx.closePath();
      cx.fill();
      cx.restore();
    }
    return;
  }
  const t = progress(elapsed, burst.duration, burst.kind === "ripple");
  const remaining = t.mul(-1).add(1);
  if (burst.kind === "splash") {
    cx.fillStyle = burst.ink;
    cx.globalAlpha = remaining.mul(0.9);
    for (const d of burst.drops) {
      const r = d.size / 2;
      cx.beginPath();
      cx.arc(t.mul(d.dx).add(r), t.mul(d.dy).add(r), r, 0, circle);
      cx.fill();
    }
  } else if (burst.kind === "ripple") {
    // The box shadow is outside the disk. Both the element opacity and
    // the shadow/background alpha fade to zero.
    cx.globalAlpha = remaining.mul(remaining).mul(0.8);
    cx.fillStyle = "#1c19171a";
    cx.strokeStyle = "#1c1917cc";
    const radius = t.mul(35);
    cx.beginPath();
    cx.arc(0, 0, radius, 0, circle);
    cx.fill();
    cx.lineWidth = remaining.mul(4);
    cx.beginPath();
    cx.arc(0, 0, radius.add(remaining.mul(2)), 0, circle);
    cx.stroke();
  } else if (burst.kind === "mist") {
    cx.globalAlpha = remaining.mul(0.8);
    cx.translate(0, t.mul(-68));
    const scale = t.mul(1.5).add(0.5);
    cx.scale(scale, scale);
    const fog = cx.createRadialGradient(0, 0, 0, 0, 0, 21);
    mist.forEach((color, i) => fog.addColorStop(i / (mist.length - 1), color));
    cx.fillStyle = fog;
    cx.fillRect(-21, -21, 42, 42);
  } else {
    cx.translate(
      pop(t, 0, 0, burst.side),
      pop(t, 0, 0, -80 + burst.size * 0.75),
    );
    const scale = pop(t, 0.5, 1.2, 1);
    cx.scale(scale, scale);
    cx.font = "bold " + burst.size + "px sans-serif";
    cx.textAlign = "center";
    cx.textBaseline = "middle";
    cx.shadowColor = "#ffffffcc";
    cx.shadowOffsetY = 1;
    cx.fillStyle = burst.color;
    cx.fillText(burst.text, 0, 0);
  }
}
