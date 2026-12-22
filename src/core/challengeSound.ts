import { sampleRate, wave } from "./wave.ts";

export type ChallengeCue = "beep" | "blast" | "recover";
const turn = Math.PI * 2;

// Web Audio uses a sine oscillator by default. Integrate the linear
// frequency ramp for the short rising recovery tone.
export function challengeWave(cue: ChallengeCue, random = Math.random) {
  if (cue === "beep") return wave(0.1, (t) => Math.sin(turn * 800 * t));
  if (cue === "recover")
    return wave(
      0.2,
      (t) => Math.sin(turn * (300 * t + 750 * t * t)) * 0.1 * (1 - t / 0.2),
    );

  // Low-pass white noise with the same exponential sweeps as the editor.
  // Keep the biquad history across coefficient changes (Web Audio Q = 1 dB).
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  const q = 10 ** (1 / 20);
  return wave(3, (t) => {
    const hz = 1000 * 0.01 ** Math.min(t / 2.5, 1);
    const phase = (turn * hz) / sampleRate;
    const cos = Math.cos(phase),
      alpha = Math.sin(phase) / (2 * q);
    const x = random() * 2 - 1;
    const y =
      (((1 - cos) / 2) * (x + 2 * x1 + x2) + 2 * cos * y1 - (1 - alpha) * y2) /
      (1 + alpha);
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y * 2 * 0.005 ** (t / 3);
  });
}
