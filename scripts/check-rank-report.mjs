import { referenceUrl } from "./reference-root.mjs";
// Read only the three reviewed 2.1.3 fragments. Both implementations see
// identical published rank fields and the same user prompt override.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { rankReportMessages } from "../src/core/rankReport.ts";
import { analyzeSources } from "../src/core/rankAnalysis.ts";
import { positions } from "../src/core/charts.ts";
function reviewed(file, start, end, hash) {
  const source =
    readFileSync(
      new URL("src/" + file, referenceUrl),
      "utf8",
    )
      .split("\n")
      .slice(start - 1, end)
      .join("\n") + "\n";
  assert.equal(createHash("sha256").update(source).digest("hex"), hash);
  return source;
}
const lines = reviewed(
  "views/NovelRank/index.vue",
  1105,
  1124,
  "354cc65f21bbdaafa881a1d973c6f279ae2c47da84eb7a8b9844f3cb814cc71f",
);
const build = reviewed(
  "config/ai-prompts.ts",
  355,
  378,
  "494b982457cab9387f0d116c59df2ebd41f398d9ccffe19c3849e589ec014726",
);
const system = reviewed(
  "config/prompts/defaults-misc.ts",
  101,
  106,
  "a9f0e2662d258a2661ee8d1b3664b23cf0f29479ecf4d11fe18dbaddb7dcc985",
);
const fn =
  stripTypeScriptTypes(lines + build.replace("export const", "const")) +
  "\nbuildRankTrendReportMessages({context,...buildAiReportLines()})";
const rows = Array.from({ length: 41 }, (_, i) => ({
  id: String(i),
  title: "夜归" + i,
  author: i ? "舟" + i : "",
  category: "二级" + (i % 13),
  primary: "一级" + (i % 13),
  value: i % 3 ? "2万" : "",
  metricText: i % 3 ? "2万 人在读" : "",
  rankChange: 3,
}));
const day = "2026-01-05";
const previous = [rows[1], rows[0], ...rows.slice(2, 34)];
const model = analyzeSources(
  [
    {
      code: "a",
      category: "都市高武",
      history: [
        { day, rows },
        { day: "2026-01-03", rows: previous },
      ],
    },
  ],
  day,
  day,
  "a",
);
for (const aggregate of [false, true])
  for (const custom of [false, true])
    for (const scenario of ["top20", "filtered", "no-analysis"]) {
      const analysis =
        scenario === "no-analysis" ? analyzeSources([], day, day, "") : model;
      const ranked = positions(rows, previous);
      const page = {
        aggregate,
        metric: scenario === "filtered" ? "" : "在读",
        context:
          "番茄小说网 · 阅读榜 · 男频 · " +
          (aggregate ? "全部分类" : "都市高武") +
          " · " +
          day,
        rows: scenario === "filtered" ? ranked.slice(32) : ranked,
      };
      const override = custom ? "给出一句话建议" : undefined;
      const actual = rankReportMessages(
        custom ? { "rank-report.system": { text: override } } : undefined,
        page,
        analysis,
      );
      const ref = runInNewContext(fn, {
        context: page.context,
        promptText: (scene, slot) => {
          assert.equal(scene, "rank-report");
          assert.equal(slot, "system");
          return override ?? runInNewContext("[" + system + "].join('\\n')");
        },
        metricLabel: { value: page.metric },
        tableData: {
          value: page.rows.map((r) => ({
            rankNo: r.rank,
            bookTitle: r.title,
            authorName: r.author,
            categoryName: r.primary,
            rankChangeDelta: aggregate ? null : r.change,
            metricText: r.metricText,
          })),
        },
        analysisRankChange: {
          value: {
            list: analysis.change.map((r) => ({
              bookTitle: r.title,
              rankNo: r.rank,
              rankChange: r.change,
            })),
          },
        },
        analysisCategory: {
          value: {
            list: analysis.distribution.map((r) => ({
              categoryName: r.name,
              count: r.count,
              ratio: r.count / rows.length,
            })),
          },
        },
      });
      assert.equal(ref[0].role, "system");
      assert.equal(ref[1].role, "user");
      assert.equal(actual.system, ref[0].content);
      assert.equal(actual.user, ref[1].content);
      console.log(
        "PASS",
        aggregate ? "all" : "single",
        custom ? "edited" : "default",
        scenario,
        Buffer.byteLength(actual.system),
        Buffer.byteLength(actual.user),
      );
    }
