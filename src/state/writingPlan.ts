import { computed, effect, signal } from "nsh";
import {
  planProgress,
  typedText,
  typedAt,
  writingTime,
  type PlanPoint,
  type SessionTime,
} from "../core/writingPlan";
import type { StoragePort } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { createBackups } from "./backups";

export function createWritingPlan(
  session: Session,
  nav: Navigation,
  storage: StoragePort,
  stats: ReturnType<typeof createBackups>,
) {
  const visible = signal(false),
    position = signal<PlanPoint>({ x: 32, y: 120 }),
    time = signal<SessionTime | null>(null);
  const key = "writing.plan.position";
  let moved = false;
  void storage
    .getItem(key)
    .then((value) => {
      if (!value || moved) return;
      const point = JSON.parse(value);
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y))
        position.set({ x: point.x, y: point.y });
    })
    .catch(() => {});
  function move(next: PlanPoint) {
    moved = true;
    position.set(next);
    void storage.setItem(key, JSON.stringify(next)).catch(() => {});
  }
  const owner = computed(() =>
    session.ready() && !nav.shelf() ? session.b() : null,
  );
  effect(() => {
    owner();
    time.set(null);
    visible.set(false);
  });
  function typed(before: string, after: string) {
    if (owner() && typedText(before, after))
      time.update((t) => typedAt(t, Date.now()));
  }
  const progress = computed(() =>
    planProgress(
      session.data().preferences.otherDaily,
      stats.overview().todayManual,
    ),
  );
  const count = computed(() =>
    session.ledger.total(session.b(), session.data().preferences.wordCountMode),
  );
  return {
    visible,
    position,
    move,
    progress,
    typed,
    toggle: () => visible.update((v) => !v),
    read: (now: number) => writingTime(time(), now, count()),
    save: (target: number) =>
      stats.setPlan(target, session.data().preferences.modelDaily),
  };
}
