import { coverBrief } from "../core/coverBrief";
import type { Services } from "./ports";

// This object only describes an unconfirmed tool call. The generation permit
// is created separately after the author confirms the active book and turn.
export function coverRequest(
  args: Record<string, unknown>,
  _generate: Services["cover"],
  active: () => boolean,
) {
  const brief = coverBrief(args);
  let cancelled = false;
  return {
    brief,
    active: () => !cancelled && active(),
    cancel() {
      cancelled = true;
    },
  };
}
export type CoverRequest = ReturnType<typeof coverRequest>;
