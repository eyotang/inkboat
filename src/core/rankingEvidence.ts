import { publicLink } from "./rankBook.ts";
export { publicLink } from "./rankBook.ts";
import { positions } from "./charts.ts";
import { boardInfo, boardTitle, type RankingMatch } from "./rankingCatalog.ts";
import type { RankingArgs } from "./rankingTools.ts";
import type { Sample } from "./rankHistory.ts";
export type RankingHistory = {
  samples: Sample[];
  skipped: number;
  unavailable?: boolean;
};
export function rankingSample(
  match: RankingMatch,
  history: RankingHistory,
  args: RankingArgs,
  today: string,
  excluded: Set<string>,
) {
  const { board, query } = match;
  const source = { ...boardInfo(board), query };
  const dates = history.samples.map((s) => s.day);
  const data = args.date
    ? history.samples.find((s) => s.day === args.date)
    : history.samples[0];
  const freshness = {
    statDate: data?.day ?? null,
    stale: !data || data.day < today,
    historical: !!args.date,
  };
  const provenance = {
    source,
    dates,
    freshness,
    ...(history.skipped ? { skippedInvalidSamples: history.skipped } : {}),
  };
  if (!data)
    return {
      ...provenance,
      snapshot: null,
      note: history.unavailable
        ? "此来源缓存读取失败，未改写。"
        : "此来源在所选日期没有本地快照。",
    };
  const prior = args.compareDate
    ? history.samples.find((s) => s.day === args.compareDate)
    : undefined;
  const keyed = positions(data.rows, prior?.rows ?? []).map((item) => ({
    item,
    itemId: board.id + ":" + data.day + ":" + item.rank,
    dedupeKey: item.author.trim()
      ? item.title.trim() + "|" + item.author.trim()
      : board.platform + ":" + item.id,
    text: item.title + "\n" + (item.intro ?? ""),
  }));
  const full = args.itemIds;
  if (full?.some((id) => !keyed.some((row) => id === row.itemId)))
    throw Error("作品编号不属于所选榜单和日期，请使用上次结果中的 itemId");
  const category =
    board.category === "*" && query.category !== "*" ? query.category : "";
  const keyword = args.keyword?.trim().toLocaleLowerCase();
  const matching = keyed.filter(
    ({ item, text }) =>
      (!category ||
        category === item.category.trim() ||
        category === item.primary?.trim()) &&
      (!keyword || text.toLocaleLowerCase().includes(keyword)),
  );
  const limit = args.mode === "overview" ? 5 : (args.limit ?? 12);
  const offset = args.mode === "overview" ? 0 : (args.offset ?? 0);
  const window = full
    ? matching.filter((row) => full.includes(row.itemId))
    : matching.slice(offset, offset + limit);
  const omittedDuplicates: {
    dedupeKey: string;
    itemId: string;
    rankNo: number;
  }[] = [];
  const items = window.flatMap(({ item, itemId, dedupeKey }) => {
    if (excluded.has(dedupeKey)) {
      omittedDuplicates.push({ dedupeKey, itemId, rankNo: item.rank });
      return [];
    }
    excluded.add(dedupeKey);
    const intro = item.intro ?? "";
    return [
      {
        itemId,
        dedupeKey,
        rankNo: item.rank,
        bookId: item.id,
        bookTitle: item.title,
        authorName: item.author,
        bookUrl: item.missingBookId
          ? null
          : publicLink(board, item.id, item.bookHost),
        categoryName:
          board.platform === "qimao"
            ? item.primary || item.category
            : item.category,
        categoryMainName: item.primary,
        categorySubName:
          item.primary !== item.category ? item.category : undefined,
        intro,
        introLength: intro.length,
        statusText: item.status,
        metricText: item.value || undefined,
        ...(args.compareDate
          ? {
              prevRankNo: item.before ?? null,
              rankChangeDelta: item.change,
              metricDelta: item.heatChange,
            }
          : {}),
      },
    ];
  });
  const terms = args.countTerms;
  const matches = terms
    ? window
        .filter((row) => terms.some((term) => row.text.includes(term)))
        .map((row) => row.itemId)
    : [];
  return {
    ...provenance,
    snapshot: {
      sourceId: board.id,
      statDate: data.day,
      fetchedAt: data.fetchedAt ?? null,
      origin: data.origin ?? "online",
      total: matching.length,
      sourceTotal: data.rows.length,
      items,
    },
    range: {
      offset: full ? null : offset,
      sampled: window.length,
      returned: items.length,
      omittedDuplicates,
      nextOffset:
        !full && offset + limit < matching.length ? offset + limit : null,
      mode: full ? "detail" : "overview",
    },
    citation:
      boardTitle(board) + "·" + data.day + "·实际返回" + items.length + "本",
    ...(category
      ? {
          categoryFilter: {
            name: category,
            scope: "items_in_total_ranking",
            note: "按条目分类筛选频道总榜，名次沿用原榜。",
          },
        }
      : {}),
    ...(args.compareDate
      ? {
          comparison: {
            requestedDate: args.compareDate,
            available: !!prior,
            date: prior?.day ?? null,
          },
        }
      : {}),
    ...(terms
      ? {
          statistics: {
            rule: "书名或完整简介原文包含任一指定词，逐字匹配",
            terms,
            denominator: window.length,
            matches,
            count: matches.length,
          },
        }
      : {}),
  };
}
export function rankingEvidence(
  matches: RankingMatch[],
  histories: Map<number, RankingHistory>,
  args: RankingArgs,
  today: string,
  cacheOnly: boolean,
) {
  if (!matches.length) throw Error("未选定榜单");
  if (matches.length > 1 && args.itemIds)
    throw Error("请在单个榜单中使用 itemIds");
  const excluded = new Set(args.excludeKeys);
  const samples = matches.map((match) =>
    rankingSample(
      match,
      histories.get(match.board.id) ?? { samples: [], skipped: 0 },
      args,
      today,
      excluded,
    ),
  );
  if (args.mode !== "overview") return { ...samples[0], cacheOnly };
  return {
    mode: "explore",
    cacheOnly,
    sourceCount: samples.length,
    samples,
    scope: samples.map((row) => row.source),
    note: "每榜前五本，保留来源和日期，不跨榜重新排名。",
  };
}
