import { signal, effect, cleanup } from "nsh";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createChallenge(
  { data, edit, c, ready }: Session,
  nav: Navigation,
) {
  const remaining = signal(-1);
  let timer: number | undefined, owner: ReturnType<typeof c> | undefined;
  const duration = () => data().preferences.challenge;
  function stop() {
    clearTimeout(timer);
    owner = undefined;
    remaining.set(-1);
  }
  cleanup(stop);
  const enabled = () =>
    ready() &&
    duration() > 0 &&
    !nav.shelf() &&
    !nav.panel() &&
    !nav.section() &&
    !nav.richVisible();
  effect(() => {
    if (!enabled() || owner !== c()) stop();
  });
  function input() {
    stop();
    if (!enabled()) return;
    owner = c();
    const tick = (n: number) => {
      if (owner !== c() || !enabled()) {
        stop();
        return;
      }
      remaining.set(n);
      if (n) timer = setTimeout(() => tick(n - 1), 1000);
    };
    timer = setTimeout(() => tick(3), duration() * 1000);
  }
  return {
    remaining,
    input,
    duration,
    select: (value: number) => {
      stop();
      edit(() => {
        data().preferences.challenge = value;
      });
    },
  };
}
