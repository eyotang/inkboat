import test from "node:test";
import assert from "node:assert/strict";
import {
  possibleMarks,
  spacingPreview,
  withoutLine,
} from "../src/core/ocrProof.ts";
import { scanResult, extractLocal } from "../src/core/studyScan.ts";

test("空格建议只在汉字间，保留章名分隔、缩进、制表、标点、英文、数字与换行", () => {
  const raw =
    "第二章 海 风\n　　海 风　帆 𠀀 字， 港 口。\nA  B 2026 年 新 船 3 条\n甲\t乙\n第 三 章　蓝 船";
  const next =
    "第二章 海风\n　　海风帆𠀀字， 港口。\nA  B 2026 年新船 3 条\n甲\t乙\n第三章　蓝船";
  assert.equal(spacingPreview(raw), next);
  assert.equal(spacingPreview(next), next);
});
test("疑似装饰仅列出候选，重复行按位置只移除指定一行，分段边界不冒充短行", () => {
  const raw = "第一章 船\nI\n岸边。\nI\n蓝色小船在风里轻轻摇动\n_ / \\";
  assert.deepEqual(
    possibleMarks(raw).map((m) => m.line),
    [2, 4, 6],
  );
  assert.equal(
    withoutLine(raw, 4),
    "第一章 船\nI\n岸边。\n蓝色小船在风里轻轻摇动\n_ / \\",
  );
  assert.deepEqual(possibleMarks("a\nb\nc", false, false), [
    { line: 2, value: "b" },
  ]);
  assert.equal(withoutLine(raw, 0), raw);
});
test("混合提取区分文字层、OCR 和空白页，只把原始提取结果交给校对", async () => {
  const raw = ["第 一 章 标题\r\n文 字 层", "图 中 汉 字\nX", ""];
  let pos = 1;
  const result = await extractLocal(
    "pdf",
    false,
    async (tool,args) =>
      tool === "pdfinfo" ? "Pages: 3" : tool === "pdftotext"
        ? (args[1]==="1" ? raw[0] : "") + "\f"
        : tool === "tesseract"
          ? raw[pos++]
          : "",
    new AbortController().signal,
    () => {},
  );
  assert.deepEqual(
    result.review.map((p) => p.scanned),
    [false, true, true],
  );
  assert.equal(result.blank, 1);
  assert.equal(result.review[1].text, raw[1]);
  assert.equal(result.text, "第 一 章 标题\n文 字 层\n\n图 中 汉 字\nX");
  assert.deepEqual(scanResult(["无须校对"], 0).review, [{text:"无须校对",scanned:false}]);
});
