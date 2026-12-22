import test from "node:test";
import assert from "node:assert/strict";
import {
  readInvocations,
  recordMetadata,
  recordText,
  recordTime,
  recordDuration,
  filterRecords,
  recordPage,
  recordRange,
  recordScenes,
  summarizeInvocations,
  maxRecords,
} from "../src/core/records.ts";

const sample = {
  book: "南城",
  bookId: 1,
  task: "续写",
  image: false,
  model: "Ink-001",
  start: new Date(2024, 1, 29, 23, 59, 59, 999).getTime(),
  duration: 1199,
  inputTokens: 10,
  outputTokens: 20,
  status: "成功",
};

test("旧版调用记录仍可读，新上限 1000，拒绝损坏的日期、计数与未完成记录", () => {
  assert.deepEqual(readInvocations(null), []);
  assert.deepEqual(readInvocations(JSON.stringify([sample])), [sample]);
  assert.equal(maxRecords, 1000);
  assert.equal(
    readInvocations(JSON.stringify(Array(maxRecords).fill(sample))).length,
    maxRecords,
  );
  for (const value of [
    Array(maxRecords + 1).fill(sample),
    [{ ...sample, start: Number.MAX_SAFE_INTEGER }],
    [{ ...sample, outputTokens: 1.5 }],
    [{ ...sample, estimated: "是" }],
    [{ ...sample, status: "生成中" }],
  ])
    assert.throws(() => readInvocations(JSON.stringify(value)), /调用记录无效/);
});

test("调用记录只接受概要字段，内存预览不显示凭据、链接或图片响应", () => {
  const hidden = {
    ...sample,
    input: "私有正文",
    output: "模型答复",
    apiKey: "secret",
    errorMsg: "私密错误",
    unknown: { token: "key" },
  };
  assert.deepEqual(recordMetadata(hidden), sample);
  assert.deepEqual(readInvocations(JSON.stringify([hidden])), [sample]);
  const sensitive = [
    "Authorization: Bearer hide1",
    "X-Api-Key: hide2",
    "sk-abcdef123hide3",
    "https://image.invalid/?token=hide4",
    "data:image/png;base64,hide5",
    "密钥：hide6",
    "API_KEY=hide7",
    "password=hide8",
  ].join("\n");
  const preview = recordText("可见\n" + sensitive + "\n" + "海".repeat(3000));
  assert.equal(recordText("海".repeat(2500)).length, 2000);
  assert.equal(recordText("海".repeat(1999) + "🌊").length, 1999);
  assert.ok(preview.length <= 2000);
  assert.ok(preview.startsWith("可见"));
  assert.ok(!/hide|http|png|image/.test(preview));
  assert.ok(
    !JSON.stringify(
      recordMetadata({
        ...sample,
        task: sensitive,
        model: sensitive,
        book: sensitive,
      }),
    ).includes("hide"),
  );
});

test("筛选使用本机日历首尾日期，跨闰日、跨年与精确时长", () => {
  const march = new Date(2024, 2, 1, 0, 0, 0);
  const all = [
    { ...sample, start: new Date(2024, 1, 29, 0, 0, 0).getTime() },
    sample,
    { ...sample, start: march.getTime() },
  ];
  assert.equal(recordTime(sample.start), "2024-02-29 23:59:59");
  assert.deepEqual(recordRange(7, march), ["2024-02-24", "2024-03-01"]);
  assert.deepEqual(recordRange(7, new Date(2025, 0, 2)), [
    "2024-12-27",
    "2025-01-02",
  ]);
  assert.deepEqual(recordRange(0, march), ["", ""]);
  assert.deepEqual(
    filterRecords(all, { start: "2024-02-29", end: "2024-02-29" }),
    [sample, all[0]],
  );
  assert.deepEqual(filterRecords(all, { start: "2024-03-01" }), [all[2]]);
  assert.deepEqual(filterRecords(all, { end: "2024-02-28" }), []);
  assert.deepEqual([0, 999, 1000, 1199].map(recordDuration), [
    "-",
    "999ms",
    "1.0s",
    "1.2s",
  ]);
});

test("关键词可查同次预览，组合筛选不串书，统计针对匹配全集，翻页与越界复位", () => {
  const image = {
    ...sample,
    bookId: 0,
    book: "外部",
    image: true,
    status: "已取消",
    task: "角色立绘",
    inputTokens: 0,
    outputTokens: 0,
  };
  const rows = [
    ...Array.from({ length: 26 }, (_, i) => ({
      ...sample,
      start: sample.start + i,
    })),
    image,
  ];
  const preview = (row) =>
    row === rows[0] ? { input: "海上", output: "船来" } : undefined;
  assert.equal(recordScenes(rows).length, 2);
  assert.equal(
    filterRecords(rows, { kind: "文字 AI", bookId: 1, keyword: " iNK-001 " })
      .length,
    26,
  );
  assert.deepEqual(
    filterRecords(rows, {
      kind: "生图 AI",
      bookId: 0,
      status: "已取消",
      scene: "角色立绘",
      keyword: "外部",
    }),
    [image],
  );
  assert.deepEqual(
    filterRecords(rows, { kind: "文字 AI", scene: "角色立绘" }),
    [],
  );
  assert.deepEqual(filterRecords(rows, { keyword: "船来" }), []);
  for (const keyword of ["船来", "海上"])
    assert.deepEqual(filterRecords(rows, { keyword }, preview), [rows[0]]);
  const found = filterRecords(rows, { status: "成功" });
  assert.equal(recordPage(found, 1, 10).rows[0], rows[25]);
  assert.deepEqual(recordPage(found, 4, 10), {
    current: 3,
    pages: 3,
    rows: found.slice(20),
  });
  assert.equal(recordPage(found, 1, 30).rows.length, 26);
  assert.deepEqual(summarizeInvocations(found), {
    total: 26,
    success: 26,
    failed: 0,
    unknown: 0,
    input: 260,
    output: 520,
  });
});
