import type { RankingRow } from "../core/charts";
import type { RankBucket as Bucket } from "../core/rankAnalysis";
import { fanqieFile, fanqieOptions, type FanqieKind } from "../core/fanqie";
import {
  dayKey,
  record,
  recentSample,
  recoverHistory,
  validateRows,
  type Sample,
} from "../core/rankHistory";
import type { Desktop } from "../persistence/ports";
import type { Services } from "./ports";

type Scope = { girl: boolean; kind: FanqieKind };
export function createFanqieBatch(
  disk: Desktop,
  fetchCategory: Services["fanqie"],
) {
  const memory = new Map<string, Sample[]>();
  const path = (code: string) => disk.dataDir + "/" + fanqieFile(code);
  async function read(scope: Scope, current: () => boolean) {
    const names = disk.dataDir
      ? new Set((await disk.rankFiles()).map((f) => f.name))
      : undefined;
    const buckets: Bucket[] = [];
    for (const row of fanqieOptions(scope.girl, scope.kind)) {
      if (!current()) break;
      let history: Sample[] = [],
        invalid = false;
      if (!names) history = memory.get(row.code) ?? [];
      else if (names.has(fanqieFile(row.code))) {
        try {
          const saved = recoverHistory(await disk.readText(path(row.code)));
          history = saved.rows;
          invalid = saved.skipped > 0;
        } catch {
          invalid = true;
        }
      }
      buckets.push({ ...row, history, invalid });
    }
    return buckets;
  }
  async function update(
    buckets: Bucket[],
    current: () => boolean,
    stopping: () => boolean,
    progress: (text: string) => void,
    onFetched?: (rows: RankingRow[]) => void,
  ) {
    if (!fetchCategory) throw Error();
    let updated = 0,
      cached = 0;
    const failures: string[] = [];
    for (const [i, bucket] of buckets.entries()) {
      if (!current() || stopping()) break;
      const today = dayKey(new Date());
      const { code, history, category } = bucket;
      const existing = history.find((s) => s.day === today);
      if (recentSample(existing, Date.now(), true)) {
        cached++;
        continue;
      }
      if (bucket.invalid || history.some((s) => s.day > today)) {
        failures.push(category);
        continue;
      }
      progress("正在抓取 " + (i + 1) + "/" + buckets.length + " · " + category);
      try {
        const rows = await fetchCategory(code);
        if (!current()) break;
        validateRows(rows);
        const fetchedAt = Date.now(),
          day = dayKey(new Date(fetchedAt));
        if (day < today) throw Error();
        if (day === today && existing && existing.rows.length > rows.length) {
          cached++;
          continue;
        }
        const next = record(history, {
          day,
          fetchedAt,
          rows,
        }).samples;
        if (disk.dataDir) await disk.atomic(path(code), JSON.stringify(next));
        else memory.set(code, next);
        bucket.history = next;
        onFetched?.(rows);
        updated++;
      } catch {
        failures.push(category);
      }
      if (current() && !stopping() && i + 1 < buckets.length)
        await new Promise<void>((done) => setTimeout(done, 1200));
    }
    const processed = updated + cached + failures.length;
    return (
      (processed < buckets.length ? "已停止" : "抓取完成") +
      "（" +
      processed +
      "/" +
      buckets.length +
      "）：更新 " +
      updated +
      " 个分类" +
      (cached ? "，使用已有数据 " + cached + " 个" : "") +
      (failures.length
        ? "，失败 " + failures.length + " 个（" + failures.join("、") + "）"
        : "")
    );
  }
  return {
    read,
    update,
    recall: (code: string) => memory.get(code) ?? [],
    remember: (code: string, history: Sample[]) => memory.set(code, history),
  };
}
