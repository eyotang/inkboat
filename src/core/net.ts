type Counts = {
  days: Record<string, number>;
  deductions?: Record<string, number>;
};
export function credited(chapter: Counts, day: string) {
  return (chapter.days[day] ?? 0) - (chapter.deductions?.[day] ?? 0);
}
// Only edits in this open book session can offset each other. The durable ledger
// stores deductions, never a mutable allowance that a later session can spend.
export function createLedger() {
  let current: { chapters: Counts[] } | undefined,
    day = "";
  const credits = new Map<Counts, number>();
  function reset() {
    current = undefined;
    credits.clear();
  }
  function record(
    owner: { chapters: Counts[] },
    chapter: Counts,
    key: string,
    delta: number,
  ) {
    if (current !== owner || day !== key) {
      reset();
      current = owner;
      day = key;
    }
    if (delta > 0) {
      credits.set(chapter, (credits.get(chapter) ?? 0) + delta);
      return;
    }
    if (!delta) return;
    let left = -delta;
    for (const c of new Set([chapter, ...credits.keys()])) {
      const available = credits.get(c) ?? 0;
      if (!available || !owner.chapters.includes(c)) continue;
      const debit = Math.min(left, available, credited(c, key));
      const offsets = (c.deductions ??= {});
      offsets[key] = (offsets[key] ?? 0) + debit;
      credits.set(c, available - debit);
      left -= debit;
      if (!left) break;
    }
  }
  return { reset, record };
}
