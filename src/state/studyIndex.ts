import { signal, computed } from "nsh";
import {
  batchLimit,
  filters,
  upcoming,
  matching,
  studyRows,
  type StudyFilter,
  type StudyRow,
} from "../core/studyWork";
import type { studyPlan } from "../core/report";
import type { Session } from "./session";

export function createStudyIndex(
  { b }: Session,
  plan: () => ReturnType<typeof studyPlan>,
  open: () => boolean,
  live: () => StudyRow["chapter"][],
  invalidate: () => void,
) {
  const expanded = signal(false),
    query = signal(""),
    filter = signal<StudyFilter>("全部"),
    page = signal(0);
  const picks = signal<StudyRow[]>([]);
  const rows = computed(() =>
    open() ? studyRows(b().chapters, plan(), live()) : [],
  );
  const next = computed(() => upcoming(rows()));
  const filtered = computed(() => matching(rows(), filter(), query()));
  const selected = computed(() =>
    rows().filter(
      (r) =>
        r.key &&
        picks().some((p) => p.chapter === r.chapter && p.key === r.key),
    ),
  );
  const resumable = computed(() => rows().filter((r) => r.resumable));
  const counts = computed(() =>
    filters.map((value) => ({
      value,
      total: matching(rows(), value, "").length,
    })),
  );
  const size = 6;
  const start = () =>
    Math.min(
      page() * size,
      Math.max(0, Math.ceil(filtered().length / size) - 1) * size,
    );
  function reset() {
    expanded.set(false);
    filter.set("全部");
    query.set("");
    page.set(0);
    picks.set([]);
  }
  function toggle(row: StudyRow) {
    invalidate();
    if (selected().includes(row))
      picks.set(selected().filter((p) => p !== row));
    else if (row.key && selected().length < batchLimit)
      picks.set([...selected(), row]);
  }
  return {
    live,
    expanded,
    query,
    filter,
    rows,
    filtered,
    next,
    selected,
    resumable,
    counts,
    start,
    size,
    toggle,
    reset,
    list: () => filtered().slice(start(), start() + size),
    setFilter: (v: StudyFilter) => {
      invalidate();
      filter.set(v);
      page.set(0);
    },
    search: (s: string) => {
      invalidate();
      query.set(s);
      page.set(0);
    },
    move: (delta: number) => page.set(Math.max(0, start() / size + delta)),
    clear: () => {
      invalidate();
      picks.set([]);
    },
  };
}
