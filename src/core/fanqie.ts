// The reference implementation 2.1.3, src/config/rank-sources.ts. The first digit is 1 for male and 0 for female.
const male = [
  ["1014", "都市高武"],
  ["257", "玄幻脑洞"],
  ["1016", "男频衍生"],
  ["1141", "西方奇幻"],
  ["1140", "东方仙侠"],
  ["8", "科幻末世"],
  ["261", "都市日常"],
  ["124", "都市修真"],
  ["273", "历史古代"],
  ["27", "战神赘婿"],
  ["263", "都市种田"],
  ["258", "传统玄幻"],
  ["272", "历史脑洞"],
  ["539", "悬疑脑洞"],
  ["262", "都市脑洞"],
  ["751", "悬疑灵异"],
  ["504", "抗战谍战"],
  ["746", "游戏体育"],
  ["718", "动漫衍生"],
] as const;
const female = [
  ["1139", "古风世情"],
  ["8", "科幻末世"],
  ["746", "游戏体育"],
  ["1015", "女频衍生"],
  ["248", "玄幻言情"],
  ["23", "种田"],
  ["79", "年代"],
  ["267", "现言脑洞"],
  ["246", "宫斗宅斗"],
  ["539", "悬疑脑洞"],
  ["253", "古言脑洞"],
  ["24", "快穿"],
  ["749", "青春甜宠"],
  ["745", "星光璀璨"],
  ["747", "女频悬疑"],
  ["750", "职场婚恋"],
  ["748", "豪门总裁"],
  ["1017", "民国言情"],
] as const;
const maleNew = [
  "1141",
  "1140",
  "8",
  "261",
  "124",
  "1014",
  "273",
  "27",
  "263",
  "258",
  "272",
  "539",
  "262",
  "257",
  "751",
  "504",
  "746",
  "718",
  "1016",
].map((id) => male.find(([code]) => code === id)!);
export const fanqieKinds = { 2: "阅读榜", 1: "新书榜" };
export type FanqieKind = keyof typeof fanqieKinds;
export function fanqieOptions(girl: boolean, kind: FanqieKind) {
  // The original source order decides which duplicate is retained.
  const list = girl ? female : kind === 1 ? maleNew : male;
  return list.map(([id, category]) => ({
    code: (girl ? "0" : "1") + "_" + kind + "_" + id,
    category,
    kind,
    girl,
  }));
}
export const fanqieSources = [false, true].flatMap((girl) =>
  ([2, 1] as const).flatMap((kind) => fanqieOptions(girl, kind)),
);
export const fanqieSource = (code: string) =>
  fanqieSources.find((source) => source.code === code);
export const fanqieTitle = (code: string) => {
  const row = fanqieScope(code);
  return row
    ? "番茄" +
        fanqieKinds[row.kind] +
        " · " +
        (row.girl ? "女频" : "男频") +
        " · " +
        row.category
    : "";
};
export const fanqieFile = (code: string) =>
  fanqieSource(code) ? "rank-fanqie-" + code + ".json" : "";
export const fanqieFileSource = (file: string) =>
  fanqieSource(/^rank-fanqie-([01]_[12]_\d{1,6})\.json$/.exec(file)?.[1] ?? "");

// An aggregate scope never names a remote URL or a snapshot file.
export function fanqieAll(girl: boolean, kind: FanqieKind) {
  return {
    girl,
    kind,
    category: "全部",
    code: (girl ? "0" : "1") + "_" + kind + "_all",
  };
}
const totals = [false, true].flatMap((girl) =>
  ([1, 2] as const).map((kind) => fanqieAll(girl, kind)),
);
export const fanqieScope = (code: string) =>
  fanqieSource(code) ?? totals.find((row) => row.code === code);
