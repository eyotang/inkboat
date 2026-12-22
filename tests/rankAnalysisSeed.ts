import { desktop } from "../src/platform/desktop";
import { rankDates } from "../src/core/rankAnalysis";
import { dayKey } from "../src/core/rankHistory";
const original = desktop.rankFiles;
const seed = async () => {
  const dates = rankDates(dayKey(new Date()), 30);
  const books = [
    "末班列车",
    "北岸来信",
    "夜渡回声",
    "两千米深蓝",
    "日落之前",
    "风起长安",
    "雾中行舟",
    "海的另一端",
    "远山灯火",
    "长夜之后",
  ];
  const scopes = [
    ["1014", "都市高武"],
    ["257", "玄幻脑洞"],
    ["8", "科幻末世"],
    ["261", "都市日常"],
    ["124", "都市修真"],
    ["273", "历史古代"],
  ];
  for (const [i, [code, category]] of scopes.entries()) {
    const history = dates.map((day, j) => {
      const n = 1 + ((i * 3 + j * (i + 1) + Math.floor(j / 3)) % 7);
      const rows = Array.from({ length: n }, (_, k) => {
        const id = String(i * 10 + ((k + j) % n) + 1);
        return {
          id,
          title: books[(k + j) % n] + (i ? " · " + category : ""),
          author: ["江河", "周林", "苍山"][k % 3],
          category,
          value: String(140 - i * 19 - k * 7) + "万",
        };
      });
      if (!i && j % 4 !== 0)
        rows.splice(j % (rows.length + 1), 0, {
          id: "100",
          title: "花与故人",
          author: "林舟",
          category,
          value: "198万",
        });
      return { day, rows };
    });
    await desktop.atomic(
      desktop.dataDir + "/rank-fanqie-1_2_" + code + ".json",
      JSON.stringify(history),
    );
  }
};
let loading: Promise<void> | undefined;
desktop.rankFiles = async () => {
  await (loading ??= seed());
  return original();
};
