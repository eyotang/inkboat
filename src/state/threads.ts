import { signal } from "nsh";
import type { Session } from "./session";
export function createThreads(
  { b, edit, ready }: Session,
  busy: () => boolean,
  select: (id: string) => void,
  current: () => string,
) {
  const opened = signal(false),
    query = signal(""),
    group = signal(""),
    filter = signal(""),
    trash = signal(false);
  const all = () =>
    b().runs.filter((r) => r.turn && !!r.turn.removed === trash());
  const groups = () =>
    Array.from(
      new Set(
        all()
          .map((r) => r.turn!.group || "")
          .filter(Boolean),
      ),
    );
  const results = () => {
    const q = query().trim().toLowerCase();
    const seen = new Set<string>();
    return all().filter((r) => {
      const t = r.turn!;
      if (
        seen.has(t.thread) ||
        (filter() && t.group !== filter()) ||
        ![t.question, r.output, t.group || ""].some((s) =>
          s.toLowerCase().includes(q),
        )
      )
        return false;
      seen.add(t.thread);
      return true;
    });
  };
  function reset() {
    group.set("");
    filter.set("");
    query.set("");
    trash.set(false);
    opened.set(false);
  }
  function change(id: string, restore: boolean) {
    if (!ready() || busy() || trash() !== restore) return;
    const rows = all().filter((r) => r.turn!.thread === id);
    if (!rows.length) return;
    const wasCurrent = id === current();
    edit(() => {
      for (const r of rows) r.turn!.removed = !restore;
    });
    if (restore || wasCurrent) select(restore ? id : "");
    filter.set("");
    query.set("");
    trash.set(false);
  }
  function assign() {
    if (!ready() || busy() || trash()) return;
    const rows = all().filter((r) => r.turn!.thread === current());
    if (!rows.length) return;
    edit(() => {
      for (const r of rows) r.turn!.group = group().trim();
    });
    filter.set("");
    group.set("");
  }
  return {
    opened,
    query,
    group,
    groups,
    filter,
    trash,
    results,
    reset,
    change,
    assign,
    select,
  };
}
