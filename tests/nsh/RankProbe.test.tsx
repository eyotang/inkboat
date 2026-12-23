import { test, open, expect } from "nsh/test";
const key = "qa/rank-1-0-0.json";
for (const fault of ["数字", "对象", "空号", "旧污染"])
  test("七猫异常 " + fault, async () => {
    let round = 0,
      page = 0;
    const prior = {
      day: "2025-01-01",
      rows: [
        { id: "1", title: "旧", author: "甲", category: "历史", value: "12" },
      ],
    };
    const bad = {
      day: "2025-01-02",
      rows: [{ ...prior.rows[0], category: 88 }],
    };
    const a = await open("./RankProbe.tsx", {
      platform: "macos",
      clock:{time:new Date("2025-03-01T12:00:00")},
      width: 1100,
      height: 900,
      storage: {
        [key]: JSON.stringify(fault === "旧污染" ? [prior, bad] : [prior]),
      },
      network: {
        "GET https://www.qimao.com/*": () => {
          page++;
          const fail = round === 1;
          return {
            body: {
              data: {
                table_data: [
                  {
                    book_id:
                      fail && page <= 2 && fault === "空号" ? "   " : page,
                    title: "书" + round + "-" + page,
                    author: "甲",
                    category2_name:
                      fail && page === 3
                        ? fault === "数字"
                          ? 88
                          : fault === "对象"
                            ? {}
                            : "历史"
                        : "历史",
                    number: 12,
                  },
                ],
              },
            },
          };
        },
      },
    });
    await a.waitFor("尚未写入");
    await a.press("继续写作");
    await a.press("工具");
    const read = async () => {
      page = 0;
      await a.press("读取当前榜前五页并对比历史");
      await a.wait(130);
    };
    await read();
    const good = a.storage()[key];
    console.log(fault, "首轮可预览", a.shows("预览汇总解读数据"));
    expect(a.shows("预览汇总解读数据")).toBe(true);
    await a.press("汇总 CSV");
    await a.wait(60);
    const csv = a.storage().csv;
    expect(csv.includes("书0-5")).toBe(true);
    expect(JSON.parse(good).length).toBe(2);
    if (fault === "旧污染") return;
    await a.wait(1800000);
    round = 1;
    await read();
    console.log(
      fault,
      "异常轮可预览",
      a.shows("预览汇总解读数据"),
      "旧样本一致",
      a.storage()[key] === good,
    );
    const clean =
      a.storage()[key] === good &&
      !a.shows("汇总 CSV") &&
      !a.shows("预览汇总解读数据") &&
      !a.shows("确认本机解读");
    round = 2;
    await read();
    console.log("第三轮", a.shows("预览汇总解读数据"));
    expect(clean).toBe(true);
    expect(a.storage().csv).toBe(csv);
    await a.press("汇总 CSV");
    await a.wait(60);
    console.log("前后 CSV", csv, a.storage().csv);
    expect(a.storage().csv.includes("书2-5")).toBe(true);
    expect(a.storage().csv.includes("书1-")).toBe(false);
    expect(JSON.parse(a.storage()[key])[1].day).toBe("2025-01-01");
  });
