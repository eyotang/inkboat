import { fanqieSources, fanqieFile } from "./fanqie.ts";
import { qidianSources, qidianFile } from "./qidian.ts";
import type { Chart } from "./charts.ts";
import { fanqieRankingIds, channelCategories } from "./rankingVocabulary.ts";
import type { RankQuery, RankingArgs } from "./rankingTools.ts";

export const sites = {
  fanqie: "番茄小说",
  qidian: "起点中文网",
  qimao: "七猫小说",
};
const aliases: Record<string, string> = {
  番茄: "fanqie",
  番茄小说网: "fanqie",
  番茄小说: "fanqie",
  起点: "qidian",
  起点中文网: "qidian",
  七猫: "qimao",
  七猫中文网: "qimao",
  七猫小说网: "qimao",
  七猫小说: "qimao",
};
const ranks = {
  reading: "阅读榜",
  new: "新书榜",
  hotsale: "畅销榜",
  monthTicket: "月票榜",
  newauthor: "新人作者新书榜",
  hot: "大热榜",
  collect: "收藏榜",
};
type Site = keyof typeof sites;
type Board = {
  id: number;
  platform: Site;
  girl: boolean;
  category: string;
  rankType: keyof typeof ranks;
  code: string;
  file: string;
  chart?: Chart;
};
const books: Board[] = [
  ...fanqieSources.map(
    (s): Board => ({
      id: fanqieRankingIds[s.code],
      platform: "fanqie",
      girl: s.girl,
      category: s.category,
      rankType: s.kind === 1 ? "new" : "reading",
      code: s.code,
      file: fanqieFile(s.code),
    }),
  ),
  ...qidianSources.map(
    (s): Board => ({
      id: Number(s.code.slice(2)),
      platform: "qidian",
      girl: s.girl,
      category: "*",
      rankType:
        s.kind === "hotsales"
          ? "hotsale"
          : s.kind === "yuepiao"
            ? "monthTicket"
            : "newauthor",
      code: s.code,
      file: qidianFile(s.code),
    }),
  ),
  ...([1, 2, 4] as const).flatMap((chart) =>
    (chart === 4 ? [false] : [false, true]).map(
      (girl): Board => ({
        id: girl
          ? chart === 1
            ? 86
            : 87
          : chart === 1
            ? 25
            : chart === 2
              ? 45
              : 46,
        platform: "qimao",
        girl,
        category: "*",
        rankType: chart === 1 ? "hot" : chart === 2 ? "new" : "collect",
        code: "",
        file: "rank-" + chart + "-" + Number(girl) + "-0.json",
        chart,
      }),
    ),
  ),
];
export const rankingBoards = books.sort((a, b) => a.id - b.id);
export type RankingMatch = { board: Board; query: RankQuery };
const audience = (board: Board) => (board.girl ? "female" : "male");
function query(board: Board, category = board.category): RankQuery {
  return {
    platform: board.platform,
    audience: audience(board),
    rankType: board.rankType,
    category,
  };
}
export function boardInfo(board: Board) {
  const channel = board.girl ? "女频" : "男频",
    rankName = ranks[board.rankType],
    categoryName = board.category === "*" ? "全分类" : board.category;
  return {
    name: channel + rankName + "·" + categoryName,
    siteCode: board.platform,
    rankType: board.rankType,
    rankName,
    gender: audience(board),
    channel,
    scope: board.category === "*" ? "all" : "category",
    categoryName,
    categoryCode: board.category === "*" ? null : board.code,
  };
}
export const boardTitle = (board: Board) =>
  sites[board.platform] + " · " + boardInfo(board).name;
export function matchTitle(match: RankingMatch) {
  return (
    boardTitle(match.board) +
    (match.board.category === "*" && match.query.category !== "*"
      ? " · 筛选" + match.query.category
      : "")
  );
}
function categories(board: Board) {
  if (board.platform === "fanqie") return { [board.code]: board.category };
  return board.girl ? {} : channelCategories[board.platform];
}
function match(args: Partial<RankQuery>): RankingMatch[] {
  const term = (s: string | undefined) => s?.trim() || "*";
  const p = term(args.platform),
    site = Object.hasOwn(aliases, p) ? aliases[p] : p;
  const a = term(args.audience),
    gender = a === "女频" ? "female" : a === "男频" ? "male" : a;
  const kind = term(args.rankType),
    category = term(args.category);
  if (site !== "*" && !Object.hasOwn(sites, site))
    throw Error("请选择番茄、起点或七猫");
  if (!["male", "female", "*"].includes(gender))
    throw Error("请指定男频或女频");
  const chosen: RankingMatch[] = [];
  for (const board of rankingBoards) {
    if (
      (site !== "*" && board.platform !== site) ||
      (gender !== "*" && gender !== audience(board)) ||
      (kind !== "*" &&
        kind !== board.rankType &&
        kind !== ranks[board.rankType])
    )
      continue;
    const options = categories(board);
    // Fanqie has distinct codes for the same genre on reading/new charts.
    const genre =
      board.platform === "fanqie"
        ? fanqieSources.find(
            (row) => row.code === category && row.girl === board.girl,
          )?.category
        : undefined;
    const resolved =
      category === "*"
        ? board.category
        : Object.hasOwn(options, category)
          ? options[category]
          : Object.values(options).find((c) => c === (genre ?? category));
    if (!resolved) continue;
    chosen.push({ board, query: query(board, resolved) });
  }
  return chosen;
}

export type RankingNotice = { reason: string; [key: string]: unknown };
export type ScopeResult =
  | { matches: RankingMatch[]; notice?: undefined }
  | { matches?: undefined; notice: RankingNotice };
function gap(args: Partial<RankQuery>): RankingNotice {
  const available = match({ ...args, category: "*" });
  const categoriesAvailable = Array.from(
    new Set(available.flatMap(({ board }) => Object.values(categories(board)))),
  );
  if (args.category && args.category !== "*" && available.length)
    return {
      needsCategoryMapping: true,
      requestedCategory: args.category,
      categories: categoriesAvailable,
      reason:
        "此分类不在所选频道的分类表中。请从目录选择，不改变作者的故事定位。",
    };
  return {
    needsSelection: true,
    query: args,
    reason: "没有匹配的真实榜单，请从目录选择平台、频道、分类和榜种。",
  };
}
export function catalogScope(args: RankingArgs): ScopeResult {
  const matches = match(args);
  return matches.length || !args.category || args.category === "*"
    ? { matches }
    : { notice: gap(args) };
}
export function rankingCatalog(
  args: RankingArgs,
  matches: RankingMatch[],
  dates: Map<number, string>,
  today: string,
  cacheOnly: boolean,
  question = "",
) {
  const authorized = resolveRankings({}, question, false).matches;
  const groups = Object.entries(sites)
    .filter(
      ([code]) =>
        !args.platform ||
        args.platform === "*" ||
        args.platform === code ||
        aliases[args.platform] === code,
    )
    .map(([siteCode, platform]) => {
      const records = matches.filter(
        ({ board }) => board.platform === siteCode,
      );
      return {
        siteCode,
        platform,
        sourceCount: records.length,
        channels: [false, true]
          .filter(
            (girl) =>
              !args.audience ||
              args.audience === "*" ||
              [girl ? "female" : "male", girl ? "女频" : "男频"].includes(
                args.audience,
              ),
          )
          .map((girl) => {
            const selected = records.filter(({ board }) => board.girl === girl);
            const cached = selected
              .flatMap(({ board }) => dates.get(board.id) ?? [])
              .sort();
            return {
              audience: girl ? "女频" : "男频",
              sourceCount: selected.length,
              cachedCount: cached.length,
              oldestDate: cached[0] ?? null,
              latestDate: cached.at(-1) ?? null,
              categories: Array.from(
                new Set(
                  selected.flatMap(({ board }) =>
                    Object.values(categories(board)),
                  ),
                ),
              ),
            };
          }),
        sources: records.map(({ board, query }) => {
          const { name, channel, rankType } = boardInfo(board),
            latestDate = dates.get(board.id) ?? null;
          return {
            name: name.replace(/·全分类$/, ""),
            query,
            siteCode,
            channel,
            rankType,
            reading: {
              sourceType: board.category === "*" ? "频道总榜" : "独立分类榜",
              preservesOriginalRank: true,
            },
            latestDate,
            cacheStatus: latestDate
              ? latestDate === today
                ? "当天快照可读"
                : "已有快照可按标注日期读取"
              : "暂无本地快照",
          };
        }),
      };
    });
  return {
    kind: "catalog",
    contentsRead: false,
    contentReading: {
      access: authorized
        ? {
            state: "authorized",
            allowedScopes: authorized.map((m) => m.query),
            selectsBoard: "author",
            cacheOnly,
          }
        : { state: "awaiting_author_scope", cacheOnly },
      category: "按作品分类筛选频道总榜，保留原名次",
      keyword: "书名和完整简介逐字匹配",
      cache: "联网更新另行确认",
    },
    groups,
    matchingSourceCount: matches.length,
  };
}

export const localOnly = (text: string) =>
  [
    /(?:只|仅)[^，。！？；\n]{0,12}(?:本地|本机|缓存|已有|离线)/,
    /(?:不要|不|勿|别|关闭|禁止|无需|拒绝|严禁)[^，。！？；\n]{0,8}(?:联网|上网|抓取|刷新|更新|爬取|网络)/,
    /(?:离线|禁网|断网|禁用网络|cacheOnly|offline|local only|仅查历史|仅看历史)/i,
  ].some((rule) => rule.test(text));
const platformNames = (text: string) =>
  (Object.keys(sites) as Site[]).filter(
    (site) => text.includes(site) || text.includes(sites[site].slice(0, 2)),
  );
function requested(text: string, options: string[]) {
  return options.filter(
    (s) =>
      text.includes(s) &&
      !options.some(
        (other) => other !== s && other.includes(s) && text.includes(other),
      ),
  );
}
function explicit(text: string) {
  const platforms = platformNames(text);
  const audiences = requested(text, ["男频", "女频"]);
  const kinds = requested(text, Object.values(ranks));
  const names = Array.from(
    new Set(rankingBoards.flatMap((board) => Object.values(categories(board)))),
  );
  const category = requested(text, names);
  return { platforms, audiences, kinds, category };
}
export function resolveRankings(
  args: RankingArgs,
  text: string,
  refresh: boolean,
): ScopeResult {
  const onlyLocal = localOnly(text) || args.cacheOnly === true;
  if (refresh && onlyLocal)
    return {
      notice: {
        blocked: true,
        reason: "作者要求只使用本地资料，本次不能刷新。",
      },
    };
  if (
    !/(?:榜|排行|排名|rankings?)/i.test(text) ||
    /(?:不|无需|不要|不用|禁止|不需要)(?:查|看|读|使用|参考|查询|读取)(?:任何|这些|最新|本地)?榜/.test(
      text,
    )
  )
    return {
      notice: {
        blocked: true,
        reason: "本次作者要求不涉及榜单内容，请先确认检索意图。",
      },
    };
  const scope = explicit(text);
  const delegated =
    /(?:自行|随意|任选|不限|全平台|全部平台|你选|你决定|你来|帮我选|代我选|自动选择)/.test(
      text,
    );
  if (!scope.platforms.length && !delegated)
    return {
      notice: {
        needsScope: true,
        reason: "请作者指定榜单平台或明确委托选择，未读取内容。",
      },
    };
  const provided = args.queries;
  if (
    !provided &&
    (scope.platforms.length !== 1 ||
      scope.audiences.length !== 1 ||
      scope.kinds.length !== 1 ||
      scope.category.length > 1)
  )
    return {
      notice: {
        needsScope: true,
        reason: "请从目录补充平台、频道、分类和榜种，或选择具体榜单范围。",
      },
    };
  const requests = provided ?? [
    {
      platform: scope.platforms[0],
      audience: scope.audiences[0],
      rankType: scope.kinds[0],
      category: scope.category[0] ?? "*",
    },
  ];
  const unique = new Map<string, RankingMatch>();
  for (const request of requests) {
    const matches = match(request);
    if (!matches.length) return { notice: gap(request) };
    for (const item of matches) {
      const { board, query } = item;
      const { channel, rankName } = boardInfo(board);
      if (
        (scope.platforms.length && !scope.platforms.includes(board.platform)) ||
        (scope.audiences.length && !scope.audiences.includes(channel)) ||
        (scope.kinds.length && !scope.kinds.includes(rankName)) ||
        (scope.category.length &&
          !scope.category.includes(query.category) &&
          scope.category.some((c) => match({ ...query, category: c }).length))
      ) {
        return {
          notice: {
            blocked: true,
            reason: "查询条件超出作者指定的范围，未读取榜单。",
          },
        };
      }
      unique.set(JSON.stringify(query), item);
    }
  }
  const matches = [...unique.values()];
  if (!refresh && args.mode !== "overview" && matches.length !== 1)
    return {
      notice: {
        needsSelection: true,
        reason: "条件对应多个真实榜单，请选择具体榜种或分类。",
        candidates: matches.map(({ board, query }) => ({
          name: boardInfo(board).name,
          query,
        })),
      },
    };
  return { matches };
}
