import { Sound } from "nsh";
export function clickWave() {
  const a = new Uint8Array(844),
    v = new DataView(a.buffer);
  function tag(i: number, s: string) {
    for (let j = 0; j < s.length; j++) a[i + j] = s.charCodeAt(j);
  }
  tag(0, "RIFF");
  tag(8, "WAVEfmt ");
  tag(36, "data");
  for (const [i, n] of [
    [4, 836],
    [16, 16],
    [20, 65537],
    [24, 16000],
    [28, 32000],
    [32, 1048578],
    [40, 800],
  ])
    v.setUint32(i, n, true);
  for (let i = 0; i < 400; i++)
    v.setInt16(44 + 2 * i, 6000 * Math.sin(i * 0.52) * Math.exp(-i / 65), true);
  return a;
}

export function createSound() {
  let sound: Sound | undefined;
  return {
    play: () => sound?.play(),
    toggle: async () => {
      sound = sound ? undefined : await Sound.load(clickWave());
      return !!sound;
    },
  };
}
