import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  accessibleResource,
  emptyEvaluation,
  emptyResource,
  normalizeResourceInput,
  parseResourcePacket,
  resourceCard,
  resourceFormat,
  resourcePacket,
  reviseResource,
  saveMaterial,
  readResourceStore,
} from "../src/core/piResources.ts";
import { resourceStore } from "../src/persistence/piResources.ts";
const draft = emptyResource();
const material = {
  ...draft,
  title: "片段",
  content: "原创样本",
  problem: "开头",
  source: { ...draft.source, title: "本人", rightsNote: "教学使用" },
};
const book = { localBookId: 1, resourceScopeId: crypto.randomUUID() };
const review = { type: "review", reviewer: "校对", notes: "与原文一致" };
const input = {
  ...emptyEvaluation(),
  model: "离线模拟",
  reviewer: "作者",
  notes: "比较样本",
  scope: "奇幻",
  task: "起承转合",
  conclusion: "supports",
  outputRefs: ["盲评甲", "盲评乙"],
};
test("独立资源库保存前核对旧版，模拟磁盘外部写入不会覆盖", async () => {
  let diskText = null;
  const disk = {
    dataDir: "qa",
    readText: async (path) => {
      assert.equal(path, "qa/pi-writing-resources.json");
      if (diskText == null) throw Object.assign(Error(), { code: "ENOENT" });
      return diskText;
    },
    atomic: async (path, raw) => {
      assert.equal(path, "qa/pi-writing-resources.json");
      diskText = raw;
    },
  };
  const a = resourceStore(disk);
  assert.deepEqual(await a.load(), []);
  const original = saveMaterial(material);
  await a.save([original]);
  const b = resourceStore(disk);
  const rows = await b.load();
  assert.equal(rows[0].current.content, material.content);
  const next = reviseResource(original, review);
  await a.save([next]);
  await assert.rejects(b.save([]), /写作资源已发生变化/);
  assert.equal(JSON.parse(diskText)[0].history.length, 1);
  diskText = "{";
  await assert.rejects(a.load());
  await assert.rejects(a.save([]));
  assert.equal(diskText, "{");
});
test("公共推荐只看本版最新验证，事实问题、负面结论、停用与材料修改使引用失效", () => {
  const raw = saveMaterial({ ...material, scope: "public" });
  assert.equal(accessibleResource(raw, book), false);
  assert.throws(() => reviseResource(raw, { type: "test", input }));
  const checked = reviseResource(raw, review);
  assert.throws(() =>
    reviseResource(checked, {
      type: "test",
      input: { ...input, outputRefs: [] },
    }),
  );
  for (const op of [
    { hasFactIssues: true },
    { conclusion: "mixed" },
    { conclusion: "unsupported" },
  ]) {
    assert.throws(() =>
      reviseResource(
        reviseResource(checked, { type: "test", input: { ...input, ...op } }),
        { type: "recommend" },
      ),
    );
  }
  const reviewed = reviseResource(checked, { type: "test", input });
  const good = reviseResource(reviewed, { type: "recommend" });
  assert.equal(accessibleResource(good, book), true);
  for (const type of ["enable", "withhold"])
    assert.equal(
      accessibleResource(reviseResource(good, { type }), book),
      false,
    );
  const revised = saveMaterial(
    { ...material, scope: "public", content: "修订样本" },
    good,
  );
  assert.equal(revised.current.materialVersion, 2);
  assert.equal(revised.current.version, 5);
  assert.equal(revised.current.evaluations.length, 0);
  assert.equal(revised.history[3].status, "recommended");
  assert.equal(accessibleResource(revised, book), false);
  assert.equal(
    readResourceStore(JSON.stringify([revised]))[0].current.version,
    5,
  );
  assert.throws(() =>
    readResourceStore(
      JSON.stringify([
        { ...revised, current: { ...revised.current, status: "recommended" } },
      ]),
    ),
  );
  const imported = parseResourcePacket(
    JSON.parse(resourcePacket([good])),
    "1",
  )[0];
  assert.equal(imported.id, good.id);
  assert.equal(imported.input.status, undefined);
  assert.equal(imported.input.review, undefined);
});
test("作者与单书资料范围分离，引用内容只包含本次材料，不携带审核记录或内部编号", () => {
  const single = saveMaterial(
    { ...material, scope: "book", bookId: "1" },
    undefined,
    book.resourceScopeId,
  );
  assert.equal(accessibleResource(single, book), true);
  assert.equal(accessibleResource(single, { localBookId: 1 }), false);
  assert.equal(accessibleResource(single, { ...book, localBookId: 2 }), false);
  assert.equal(
    accessibleResource(single, {
      localBookId: 1,
      resourceScopeId: crypto.randomUUID(),
    }),
    false,
  );
  const lib = initial();
  lib.books[0].resourceScopeId = book.resourceScopeId;
  assert.equal(
    decode(JSON.stringify(lib)).books[0].resourceScopeId,
    book.resourceScopeId,
  );
  lib.books[0].resourceScopeId = "同名";
  assert.throws(() => decode(JSON.stringify(lib)));
  const text = resourceCard(reviseResource(single, review).current).content;
  assert.ok(text.includes("原创样本") && text.includes("教学使用"));
  assert.ok(!text.includes(review.notes) && !text.includes(single.id));
  const pack = JSON.parse(resourcePacket([single]));
  assert.equal(pack.format, resourceFormat);
  assert.equal(JSON.stringify(pack).includes(book.resourceScopeId), false);
  assert.equal(parseResourcePacket(pack, "33")[0].input.bookId, "33");
});
test("原版格式限制、仅链接和重复标签检查", () => {
  const source = {
    ...material.source,
    rights: "link_only",
    url: "https://test.invalid/",
  };
  assert.throws(() => normalizeResourceInput({ ...material, source }));
  const link = normalizeResourceInput({
    ...material,
    source,
    content: "",
    explanation: "自行整理",
    tags: ["样本", "样本"],
  });
  assert.deepEqual(link.tags, ["样本"]);
  assert.throws(() =>
    normalizeResourceInput({
      ...link,
      source: { ...source, url: "file:///private" },
    }),
  );
  assert.throws(() =>
    parseResourcePacket({ format: "other", resources: [material] }, "1"),
  );
  assert.throws(() =>
    parseResourcePacket(
      { format: resourceFormat, resources: Array(201).fill(material) },
      "1",
    ),
  );
  assert.throws(() =>
    parseResourcePacket(
      {
        format: resourceFormat,
        resources: [material, { ...material, title: "" }],
      },
      "1",
    ),
  );
});
