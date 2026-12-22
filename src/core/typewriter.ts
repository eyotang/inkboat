// The baseline is the bottom of the caret, measured from the top of the
// visible manuscript. A trailing gap makes it reachable on the last line.
export const baselines = [0, 40, 50, 60, 70] as const;
export type Baseline = (typeof baselines)[number];
export function validBaseline(value: unknown): value is Baseline {
  return baselines.some((n) => n === value);
}
export const bottomGap = (height: number, value: Baseline) =>
  value ? Math.max(0, Math.round(height * (1 - value / 100))) : 0;

export function followCaret(
  current: number,
  height: number,
  content: number,
  bottom: number,
  value: Baseline,
) {
  if (!value || height <= 0 || bottom <= 0) return current;
  const baseline = height * (value / 100);
  // Typing never pulls the page down when moving to an earlier line.
  return (
    current +
    Math.max(0, Math.round(Math.min(content, bottom) - current - baseline))
  );
}
