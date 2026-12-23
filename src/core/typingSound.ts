import { sampleRate, wave } from "./wave.ts";
// Numeric preferences remain stable across the earlier four-tone libraries.
// Presentation order follows the reference implementation 2.1.3's typing-sounds.ts.
export const typingSounds = [
  { tone: 3, label: "青轴机械键", value: "crisp" },
  { tone: 2, label: "茶轴机械键", value: "drop" },
  { tone: 1, label: "老式打字机", value: "typewriter" },
  { tone: 4, label: "枪声音效", value: "gunshot" },
  { tone: 5, label: "狗狗汪叫", value: "dogBark" },
  { tone: 0, label: "静音", value: "none" },
] as const;

type Synth = "crisp" | "drop" | "typewriter";
const turn = 2 * Math.PI;

const switches = {
  crisp: {
    filter: 1100,
    noise: 0.22,
    noiseTime: 0.04,
    thump: 160,
    gain: 0.12,
    duration: 0.05,
  },
  drop: {
    filter: 620,
    noise: 0.3,
    noiseTime: 0.055,
    thump: 120,
    gain: 0.16,
    duration: 0.06,
  },
};

// Web Audio's lowpass Q is in dB. Bandpass uses a linear Q.
function keyFilter(band: boolean, frequency: number, q: number) {
  const w = (turn * frequency) / sampleRate;
  const alpha = Math.sin(w) / (2 * (band ? q : 10 ** (q / 20)));
  const b0 = band ? alpha : (1 - Math.cos(w)) / 2;
  const a1 = -2 * Math.cos(w);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (x: number) => {
    const y =
      (b0 * (band ? x - x2 : x + 2 * x1 + x2) - a1 * y1 - (1 - alpha) * y2) /
      (1 + alpha);
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function envelope(gain: number, t: number, duration: number) {
  return gain * (0.001 / gain) ** (t / duration);
}

// Integrate the exponential frequency sweep to get a continuous phase.
function sweep(start: number, end: number, duration: number) {
  const k = Math.log(end / start) / duration;
  return (t: number) => (turn * start * Math.expm1(k * t)) / k;
}

// Synthesize a mono PCM buffer once on selection. Keystrokes reuse the
// decoded sound, so editor input does not allocate or decode audio.
export function typingWave(type: Synth, random = Math.random) {
  if (type === "typewriter") {
    const filter = keyFilter(false, 800, 1);
    const phase = sweep(400, 100, 0.08);
    return wave(
      0.08,
      (t) => filter(Math.sin(phase(t)) >= 0 ? 1 : -1) * envelope(0.25, t, 0.08),
    );
  }
  const s = switches[type];
  const filter = keyFilter(type === "crisp", s.filter, 0.9);
  const phase = sweep(s.thump, Math.max(60, s.thump * 0.65), s.duration);
  return wave(s.duration, (t) => {
    const noise =
      t < s.noiseTime
        ? filter(random() * 2 - 1) * envelope(s.noise, t, s.noiseTime)
        : 0;
    return noise + Math.sin(phase(t)) * envelope(s.gain, t, s.duration);
  });
}
