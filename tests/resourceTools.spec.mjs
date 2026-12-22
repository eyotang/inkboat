import test from "node:test";
import assert from "node:assert/strict";
import { saveMaterial, emptyResource } from "../src/core/piResources.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import { resourceUsage, validUsage } from "../src/core/resourceTools.ts";
import { initial } from "../src/core/library.ts";
const owner = initial().books[0];
owner.resourceScopeId = crypto.randomUUID();
const basic = emptyResource();
const material = {
  ...basic,
  title: "电台来电",
  content: "一段手稿\n另一段手稿",
  problem: "处理时间错位",
  tags: ["灯塔"],
  explanation: "倒叙闪回",
  source: { ...basic.source, title: "原作者", rightsNote: "内部写作样例" },
};
const rows = [
  saveMaterial(material, undefined, undefined, "author"),
  saveMaterial(
    { ...material, scope: "public" },
    undefined,
    undefined,
    "unreviewed",
  ),
  saveMaterial(
    { ...material, scope: "book", bookId: String(owner.localBookId) },
    undefined,
    "another-book",
    "other",
  ),
];
function step(name, args, db = rows) {
  const call = parseCall("c1", name, args);
  return { call, result: executeBookTool(owner, [], call, 0, "1", [], db) };
}
test("资源摘要按标签和场景匹配，隔离同编号的其他私有库和未通过验证的公开项", () => {
  const search = step("search_writing_resources", {
    query: "寻找悬念",
    context: "灯塔",
    constraints: "不要引用原文",
  });
  const hits = JSON.parse(search.result).resources;
  assert.deepEqual(
    hits.map((r) => r.id),
    ["author"],
  );
  assert(!search.result.includes("一段手稿"));
  assert.deepEqual(
    JSON.parse(
      step("search_writing_resources", {
        query: "灯塔",
        kinds: [material.kind === "market" ? "case" : "market"],
      }).result,
    ).resources,
    [],
  );
  assert.deepEqual(
    JSON.parse(
      step("search_writing_resources", { query: "不存在的描述" }).result,
    ).resources,
    [],
  );
  for (const id of ["other", "unreviewed", "unknown"])
    assert.throws(() => step("read_writing_resource", { id, version: 1 }));
});
test("资源只能按确定版本读取，历史包含段号与原因，省略原文、场景和说明", () => {
  const lookup = step("search_writing_resources", {
    query: "灯塔",
    context: "未公开细节",
  });
  const read = step("read_writing_resource", {
    id: "author",
    version: 1,
    paragraphFrom: 2,
    reason: "参考倒叙",
    includeExplanation: false,
  });
  assert.equal(JSON.parse(read.result).content, "另一段手稿");
  assert(!read.result.includes("倒叙闪回"));
  const usage = resourceUsage([lookup, read]);
  assert(validUsage(usage));
  assert(!/一段手稿|另一段手稿|未公开细节/.test(JSON.stringify(usage)));
  assert.equal(usage[1].paragraphTo, 2);
  assert.equal(usage[1].reason, "参考倒叙");
  assert(!validUsage([{ ...usage[1], version: 0 }]));
  const revision = saveMaterial({ ...material, title: "新版" }, rows[0]);
  assert.throws(() =>
    step("read_writing_resource", { id: "author", version: 1 }, [revision]),
  );
});
test("跨 16000 字符的段落保留完整 Unicode 字符，支持按偏移接着读", () => {
  const content = "甲".repeat(15999) + "🛶岸边\n末段";
  const db = [
    saveMaterial({ ...material, content }, undefined, undefined, "long"),
  ];
  const read = (opts) =>
    JSON.parse(
      step("read_writing_resource", { id: "long", version: 1, ...opts }, db)
        .result,
    );
  const a = read({});
  assert.equal(a.nextParagraph, 1);
  assert.equal(a.nextCharacterOffset, 15999);
  const b = read({
    paragraphFrom: a.nextParagraph,
    characterOffset: a.nextCharacterOffset,
  });
  assert.equal(a.content + b.content, content);
  assert.equal(b.nextParagraph, null);
  assert.throws(() => read({ characterOffset: 16000 }));
  assert.throws(() => read({ paragraphCount: 41 }));
  assert.throws(() => read({ includeExplanation: "false" }));
  assert.throws(() => read({ paragraphFrom: 3 }));
  for (const args of [
    { query: "" },
    { query: "灯塔", limit: -1 },
    { query: "灯塔", kinds: ["all"] },
    { query: "x", sessionId: "external" },
  ])
    assert.throws(() => parseCall("id", "search_writing_resources", args));
});
