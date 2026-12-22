import { computed, signal, effect, cleanup, untracked } from "nsh";
import { analyzeSources, type RankBucket } from "../core/rankAnalysis";
import { dayKey } from "../core/rankHistory";
import type { ApplicationState } from "./application";

export function createRankAnalysis(m: ApplicationState["charts"]) {
  const sources = signal<RankBucket[]>([]),
    loading = signal(false),
    error = signal(false),
    today = signal(dayKey(new Date()));
  let version = 0;
  async function refresh() {
    const token = ++version;
    const current = () => token === version;
    loading.set(true);
    error.set(false);
    today.set(dayKey(new Date()));
    try {
      const buckets = await m.analysisSources(current);
      if (current()) sources.set(buckets);
    } catch {
      if (current()) {
        sources.set([]);
        error.set(true);
      }
    } finally {
      if (current()) loading.set(false);
    }
  }
  effect(() => {
    m.fan();
    m.qi();
    m.chart();
    m.female();
    m.currentRows();
    m.samples();
    const busy = m.loading();
    untracked(() => {
      ++version;
      sources.set([]);
      if (!busy) void refresh();
      else loading.set(true);
    });
  });
  cleanup(() => {
    ++version;
  });
  const result = computed(() =>
    analyzeSources(sources(), today(), m.day(), m.fan()?.code ?? ""),
  );
  const tags = computed(() => result().tags(m.days()));
  const compared = signal<ReturnType<typeof m.comparisons> | null>(null);
  const competitors = computed(() =>
    compared() === m.comparisons() && m.selected().length
      ? result().compare(m.days(), m.comparisons())
      : null,
  );
  return {
    loading,
    error,
    refresh,
    result,
    tags,
    competitors,
    start: () => compared.set(m.comparisons()),
  };
}
