import { test, open, expect } from "nsh/test";
const key = "qa/rank-1-0-0.json";
const rows = ["1", "2", "3", "4", "5"].map((id) => ({
  id,
  title: "书" + id,
  author: "甲",
  category: "历史",
  value: "1",
}));
const days = Array.from({ length: 13 }, (_, i) => ({
  day: "2025-02-" + String(i + 1).padStart(2, "0"),
  rows,
}));
for (const day of [
  "2025-02-29",
  "2025-04-31",
  "2025-13-01",
  ["2025-02-28"],
  "2024-02-29",
  "损坏",
]) {
  test("目录日期 " + JSON.stringify(day), async () => {
    const leap = day === "2024-02-29",
      bad = day === "损坏";
    const raw = bad
      ? "{"
      : JSON.stringify([
          ...(leap ? [] : days),
          { day, rows: [rows[1], rows[0], ...rows.slice(2)] },
        ]);
    let n = 0;
    const a = await open("./RankProbe.tsx", {
      platform: "macos",
      clock:{time:new Date(leap?"2024-03-01T12:00:00":"2025-03-01T12:00:00")},
      width: 1100,
      height: 900,
      storage: { [key]: raw },
      network: {
        "GET https://www.qimao.com/*": () => ({
          body: {
            data: {
              table_data: [
                {
                  book_id: ++n,
                  title: "书" + n,
                  author: "甲",
                  category2_name: "历史",
                  number: 1,
                },
              ],
            },
          },
        }),
      },
    });
    await a.waitFor("尚未写入");
    await a.press("继续写作");
    await a.press("工具");
    await a.press("读取当前榜前五页并对比历史");
    await a.wait(165);
    if (bad) {
      expect(a.storage()[key]).toBe(raw);
      expect(a.shows("预览汇总解读数据")).toBe(false);
      return;
    }
    const saved = JSON.parse(a.storage()[key]);
    console.log(
      "目录",
      JSON.stringify(day),
      saved.map((x: any) => x.day),
      a.shows("预览汇总解读数据"),
    );
    expect(a.shows("预览汇总解读数据")).toBe(true);
    expect(saved.length).toBe(leap ? 2 : 14);
    expect(saved[1].day).toBe(leap ? "2024-02-29" : "2025-02-13");
    if (!leap) {
      expect(saved.at(-1).day).toBe("2025-02-01");
      expect(a.shows("已跳过 1 份无效旧样本")).toBe(true);
    }
  });
}
