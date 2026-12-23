import { calendarDate } from "./dates.ts";
export const rankingNames = {
  list_rankings: "查看榜单目录",
  read_rankings: "读取榜单快照",
  refresh_rankings: "刷新指定榜单",
};
export type RankingName = keyof typeof rankingNames;
export const isRanking = (name: unknown): name is RankingName =>
  typeof name === "string" && Object.hasOwn(rankingNames, name);
const field = { type: "string", minLength: 1, maxLength: 120 };
const fields = {
  platform: {
    ...field,
    description: "fanqie、qidian、qimao 或目录中的平台名称",
  },
  audience: { ...field, description: "male / female 或男频 / 女频" },
  category: { ...field, description: "目录中的分类名，频道总榜按作品分类筛选" },
  rankType: {
    ...field,
    enum: [
      "*",
      "reading",
      "hotsale",
      "monthTicket",
      "newauthor",
      "hot",
      "new",
      "collect",
      "阅读榜",
      "畅销榜",
      "月票榜",
      "新人作者新书榜",
      "大热榜",
      "新书榜",
      "收藏榜",
    ],
  },
};
export type RankQuery = Record<keyof typeof fields, string>;
type Args = Record<string, unknown>;
export type RankingArgs = Partial<RankQuery> & {
  queries?: RankQuery[];
  date?: string;
  compareDate?: string;
  mode?: "overview" | "single";
  cacheOnly?: boolean;
  keyword?: string;
  limit?: number;
  offset?: number;
  countTerms?: string[];
  itemIds?: string[];
  excludeKeys?: string[];
};
const keys = Object.keys(fields) as (keyof RankQuery)[];
// 74 independent sources + 10 overall charts, plus the selectable categories
// in each overall chart from the reference implementation 2.1.3 ranking-scope.ts.
const maxQueries = 84 + 15 * 3 + 9 * 3;
const queries = {
  type: "array",
  minItems: 1,
  maxItems: maxQueries,
  items: {
    type: "object",
    properties: fields,
    required: keys,
    additionalProperties: false,
  },
};
const array = (maxItems: number, maxLength: number, minItems = 1) => ({
  type: "array",
  items: { type: "string", minLength: 1, maxLength },
  minItems,
  maxItems,
});
const read = {
  queries,
  mode: { type: "string", enum: ["single", "overview"], default: "single" },
  date: { type: "string", description: "YYYY-MM-DD，历史缺失不回退" },
  compareDate: { type: "string", description: "YYYY-MM-DD，保留原名次" },
  cacheOnly: { type: "boolean" },
  keyword: { type: "string", maxLength: 1000 },
  limit: { type: "integer", minimum: 1, maximum: 20 },
  offset: { type: "integer", minimum: 0 },
  countTerms: array(10, 40),
  itemIds: array(3, 100),
  excludeKeys: array(100, 1000, 0),
};
function spec(
  name: RankingName,
  description: string,
  properties: Args,
  required: string[] = [],
) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    },
  };
}
export const rankingTools = [
  spec(
    "list_rankings",
    "查看榜单目录中的平台、频道、分类、榜种与缓存日期，不含作品内容，不联网。",
    fields,
  ),
  spec(
    "read_rankings",
    "按目录 query 或作者已明确的范围读本地榜单。single 单榜，多榜返回候选；overview 每榜前五，保留原名次、日期与简介。* 仅代表作者允许不限的维度。历史日不刷新，cacheOnly 只读本地。",
    read,
  ),
  spec(
    "refresh_rankings",
    "按目录 query 提交联网刷新计划，只在作者核对具体范围和耗时并批准后补齐缺失当天数据的榜单；只读本地不可刷新。",
    { queries },
    ["queries"],
  ),
];
function validateFields(value: unknown, all = false) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("榜单查询格式错误");
  if (
    (all && Object.keys(value).length !== keys.length) ||
    Object.entries(value).some(
      ([key, v]) =>
        !Object.hasOwn(fields, key) ||
        typeof v !== "string" ||
        !v.trim() ||
        v.length > 120,
    )
  )
    throw Error("查询条件须为平台、频道、分类和榜种");
  const type = (value as RankQuery).rankType;
  if (type !== undefined && !fields.rankType.enum.includes(type.trim()))
    throw Error("未知榜种");
}
export function validateRanking(name: unknown, args: Args) {
  if (
    !isRanking(name) ||
    !args ||
    typeof args !== "object" ||
    Array.isArray(args)
  )
    throw Error("榜单参数异常");
  if (name === "list_rankings") return validateFields(args);
  if (
    Object.keys(args).some((k) =>
      name === "refresh_rankings" ? k !== "queries" : !Object.hasOwn(read, k),
    )
  )
    throw Error("榜单不接受内部编号或额外参数");
  if (name === "refresh_rankings" || args.queries !== undefined) {
    if (
      !Array.isArray(args.queries) ||
      !args.queries.length ||
      args.queries.length > maxQueries
    )
      throw Error("榜单范围无效");
    args.queries.forEach((v) => validateFields(v, true));
  }
  for (const key of ["date", "compareDate"])
    if (args[key] !== undefined && !calendarDate(args[key]))
      throw Error("榜单日期无效");
  const { limit, offset, keyword, cacheOnly, mode } = args;
  if (
    (limit !== undefined &&
      (!Number.isSafeInteger(limit) ||
        Number(limit) < 1 ||
        Number(limit) > 20)) ||
    (offset !== undefined &&
      (!Number.isSafeInteger(offset) || Number(offset) < 0)) ||
    (keyword !== undefined &&
      (typeof keyword !== "string" || keyword.length > 1000)) ||
    (cacheOnly !== undefined && typeof cacheOnly !== "boolean") ||
    (mode !== undefined && mode !== "single" && mode !== "overview")
  )
    throw Error("榜单筛选参数无效");
  for (const key of ["itemIds", "countTerms", "excludeKeys"] as const) {
    const rows = args[key],
      spec = read[key];
    if (
      rows !== undefined &&
      (!Array.isArray(rows) ||
        rows.length < spec.minItems ||
        rows.length > spec.maxItems ||
        rows.some(
          (v) =>
            typeof v !== "string" ||
            !v.trim() ||
            v.length > spec.items.maxLength,
        ) ||
        (key === "itemIds" && new Set(rows).size !== rows.length))
    )
      throw Error("榜单编号、排除项或统计词无效");
  }
}
