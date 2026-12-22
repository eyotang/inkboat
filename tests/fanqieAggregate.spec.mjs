import test from "node:test";
import assert from "node:assert/strict";
import { aggregateFanqie, mergeFanqie } from "../src/core/fanqieAggregate.ts";
import {
  fanqieAll,
  fanqieOptions,
  fanqieScope,
  fanqieSource,
  fanqieFile,
} from "../src/core/fanqie.ts";
import { rankFeedback } from "../src/core/feedback.ts";
const row = (id, value) => ({
  id,
  title: id,
  category: "都市高武",
  author: "林",
  value,
});
test("番茄全部分类分组只用于汇总，不能用作单榜采集或文件名", () => {
  for (const girl of [true, false])
    for (const kind of [1, 2]) {
      const scope = fanqieAll(girl, kind);
      assert.deepEqual(fanqieScope(scope.code), scope);
      assert.equal(fanqieSource(scope.code), undefined);
      assert.equal(fanqieFile(scope.code), "");
      assert.equal(fanqieOptions(girl, kind).length, girl ? 18 : 19);
      const data = Object.fromEntries(
        rankFeedback({
          fan: scope,
          query: "",
          category: "",
          day: "",
          compareDay: "",
        }),
      );
      assert.equal(data.categoryName, "全部");
      assert.equal(data.分类编码, undefined);
      assert.equal(data.榜单类型, kind === 1 ? "new" : "reading");
    }
  assert.equal(fanqieOptions(false, 1)[0].code, "1_1_1141");
});
test("同书保留首个来源，混合万、亿和缺失值，同热度保留顺序", () => {
  const merged = mergeFanqie([
    [row("甲", "3万"), row("乙", "2,230"), row("丙", "—")],
    [row("甲", "1亿"), row("丁", "30000"), row("戊", "0.2亿")],
  ]);
  assert.deepEqual(
    merged.map((x) => x.id),
    ["戊", "甲", "丁", "乙", "丙"],
  );
  assert.equal(merged[1].value, "3万");
});
test("各来源最新与指定统计日分离，未来快照不参与排名", () => {
  const snap = (day, id) => ({
    day: "2026-01-0" + day,
    rows: [row(id, "1万")],
  });
  const result = aggregateFanqie(
    [[snap(1, "旧"), snap(3, "新")], [snap(4, "未来"), snap(2, "次")], []],
    "2026-01-03",
  );
  assert.deepEqual(
    result.latest.map((x) => x.id),
    ["新", "次"],
  );
  assert.deepEqual(
    result.samples.map((s) => s.rows.map((x) => x.id)),
    [["新"], ["次"], ["旧"]],
  );
  assert.equal(result.count, 2);
});
