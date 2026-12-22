// Only the matcher used by the word library is bundled.
export function match(
  text: string,
  query: string,
  options: { precision: "start"; continuous: true },
): number[] | null;
