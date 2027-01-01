export const sampleRate = 44100;

export function monoPcm(frames: number, rate: number) {
  const bytes = new Uint8Array(44 + 2 * frames);
  const view = new DataView(bytes.buffer);
  function tag(at: number, value: string) {
    for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
  }
  tag(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, 2 * rate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, 2 * frames, true);
  return bytes;
}

export function wave(duration: number, sample: (t: number) => number) {
  const frames = Math.round(sampleRate * duration);
  const bytes = monoPcm(frames, sampleRate);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < frames; i++) {
    const amplitude = Math.max(-1, Math.min(1, sample(i / sampleRate)));
    view.setInt16(44 + i * 2, Math.round(amplitude * 32767), true);
  }
  return bytes;
}
