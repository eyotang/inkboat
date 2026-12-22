import test from "node:test";
import assert from "node:assert/strict";
import { rankCsv, positions } from "../src/core/charts.ts";
import { rankCsvName } from "../src/core/feedback.ts";
import { fanqieScope } from "../src/core/fanqie.ts";
import { qidianSource } from "../src/core/qidian.ts";
import { validateRows } from "../src/core/rankHistory.ts";
import { qimao } from "../src/services/online.ts";
const book = {
  id: "1",
  title: '归,"港"',
  author: "舟",
  category: "都市",
  value: "1万",
  metricText: "1万 人在读",
  rankChange: 3,
  chapter: "风\n雨",
};
const header = "\ufeff名次,书名,作者,分类,状态,指标,名次变动,最新章节";
test("八列 UTF-8 BOM，按需引号，单榜对比优先，汇总使用网站变动", () => {
  const rows = positions([{ ...book, id: "2" }, book], [book]).slice(1);
  const line = '2,"归,""港""",舟,都市,,1万 人在读,';
  assert.equal(rankCsv(rows), header + "\n" + line + '-1,"风\n雨"');
  assert.equal(rankCsv(rows, true), header + "\n" + line + '3,"风\n雨"');
  assert.equal(rankCsv(positions([book], [book])).includes(",0,"), true);
  assert.throws(() => validateRows([{ ...book, rankChange: "-2" }]));
  assert.throws(() => validateRows([{ ...book, metricText: 3 }]));
});
test("筛选后最多 1000 本，保留原序号和文本防公式前缀", () => {
  const rows = positions(
    Array.from({ length: 1003 }, (_, i) => ({
      ...book,
      id: String(i),
      title: " =X",
      chapter: "@test",
    })),
    [],
  ).slice(2);
  const lines = rankCsv(rows).split("\n");
  assert.equal(lines.length, 1001);
  assert.equal(lines[1], "3,' =X,舟,都市,,1万 人在读,3,'@test");
  assert.match(lines.at(-1), /^1002,/);
});
test("平台、频道、指标、范围、统计日期决定文件名", () => {
  const scope = { female: false, category: "", chart: 1 };
  const day = "2026-01-05";
  assert.equal(
    rankCsvName({ ...scope, fan: fanqieScope("1_2_all") }, "在读", day),
    "番茄小说网阅读榜男频在读排行榜_全部分类_2026-01-05.csv",
  );
  assert.equal(
    rankCsvName(
      { ...scope, qi: qidianSource("qd85"), category: "玄/幻:" },
      "月票",
      day,
    ),
    "起点中文网月票榜女频月票排行榜_玄_幻__2026-01-05.csv",
  );
  assert.equal(
    rankCsvName(scope, "热度", day),
    "七猫小说网大热榜男频热度排行榜_全部_2026-01-05.csv",
  );
});
test("七猫一级分类及网站降幅写入 CSV", async () => {
  const rows = await qimao(false, 1, 1, async () => ({
    ok: true,
    json: async () => ({
      data: {
        table_data: [
          {
            book_id: 12,
            title: "山",
            author: "舟",
            category1_name: "都市",
            category2_name: "高武",
            number: 25,
            unit: "万",
            index_change: -1,
            surge_rank: "7",
          },
        ],
      },
    }),
  }));
  assert.equal(
    rankCsv(positions(rows, [])),
    header + "\n1,山,舟,都市,,25万,-7,",
  );
});
