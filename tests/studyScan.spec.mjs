import assert from "node:assert/strict";
import test from "node:test";
import {
  extractLocal,
  scanKind,
  scanResult,
  scanLimit,
} from "../src/core/studyScan.ts";
import { readStudyText } from "../src/exchange/documents.ts";
import { initial, decode } from "../src/core/library.ts";
import { stageStudySource } from "../src/core/studyImport.ts";
import { createHash } from "node:crypto";
const signal = new AbortController().signal;
const nop = () => {};
const hash = (s) => createHash("sha256").update(s).digest("hex");
test("混合 PDF 只识别无文字页，分页顺序、分章、保存和重启无丢失", async () => {
  const calls = [];
  const result = await extractLocal(
    "pdf",
    false,
    async (t, args) => {
      calls.push([t, ...args]);
      if (t === "pdfinfo") return "Pages: 3";
      if (t === "pdftotext") return ["第一章 海\n海风", "", "第三章 灯塔\n星光"][Number(args[1])-1]+"\f";
      if (t === "tesseract") return "第二章 岛\n小船";
      return "";
    },
    signal,
    nop,
  );
  assert.deepEqual(
    calls.map((c) => c[0]),
    ["pdfinfo", "pdftotext", "pdftotext", "pdftoppm", "tesseract", "pdftotext"],
  );
  assert.ok(calls[3].includes("2"));
  const { text, review, ...stats } = result;
  assert.deepEqual(
    review.map((p) => p.scanned),
    [false, true, false],
  );
  assert.equal(review.map((p) => p.text).join("\n\n"), text);
  assert.deepEqual(stats, { pages: 3, ocr: 1, blank: 0 });
  const { value, fingerprint } = readStudyText("小岛.pdf", text, hash);
  value.studyScan = stats;
  Array.from(stageStudySource(value, fingerprint));
  value.localBookId = 1;
  const lib = decode(JSON.stringify({ ...initial(), books: [value] }));
  assert.deepEqual(
    lib.books[0].chapters.map((c) => c.body),
    ["海风", "小船", "星光"],
  );
  assert.deepEqual(lib.books[0].studyScan, stats);
});
test("整页、图片、旧 Word 和取消，错误不会返回半本", async () => {
  const run = async (t) =>
    t === "pdfinfo"
      ? "Pages: 2"
      : t === "antiword"
        ? "旧版正文"
        : "由图片读出";
  assert.equal((await extractLocal("pdf", true, run, signal, nop)).ocr, 2);
  assert.equal(
    (await extractLocal("jpg", false, run, signal, nop)).text,
    "由图片读出",
  );
  assert.equal(
    (await extractLocal("doc", false, run, signal, nop)).text,
    "旧版正文",
  );
  const controller = new AbortController();
  await assert.rejects(
    extractLocal(
      "pdf",
      true,
      async (t) => {
        if (t === "pdftoppm") controller.abort();
        return run(t);
      },
      controller.signal,
      nop,
    ),
    /取消/,
  );
  assert.throws(() => scanResult(["", " "], 2), /正文/);
  assert.throws(() => scanKind("坏.pdf", new Uint8Array(25)), /文件头/);
  assert.throws(() => scanKind("坏.png", new Uint8Array(100)), /图片损坏/);
  assert.throws(
    () => scanKind("大.doc", new Uint8Array(scanLimit + 1)),
    /8 MiB/,
  );
  assert.equal(
    scanKind("坏.jpg.pdf", new TextEncoder().encode("%PDF-1.4")),
    "pdf",
  );
  assert.throws(() => scanKind("假.doc", new Uint8Array(32)), /DOCX/);
});
test("scan page joins are distinct from blank lines within a page", () => {
  for (const indices of [[], [1], [0, 1]]) {
    const pages = ["甲\n\n\n乙", "丙\n\n丁"];
    const result = scanResult(pages, indices.length, indices);
    const text = result.review.map(p => p.text).join("\n");
    const { value } = readStudyText("留白.pdf", text, hash, "scan");
    assert.equal(value.chapters[0].body, "甲\n\n\n乙\n丙\n\n丁");
  }
});
test("physical blanks add no paragraph and page content retains whitespace", async () => {
  const { joinStudyPages } = await import("../src/core/studyScan.ts");
  for (const pages of [["", "  甲\n", " ", "\n乙  ", ""], ["  甲\n", "\n乙  "]]) {
    const text = joinStudyPages(pages);
    assert.equal(text, "  甲\n\n\n乙  ");
    assert.equal(readStudyText("页.pdf", text, hash, "scan").value.chapters[0].body, text);
  }
});
test("PDF final UTF-8 bytes, not source size, decide import",async()=>{
  const {checkPdfBody,joinStudyPages}=await import("../src/core/studyScan.ts");
  const pdf=new Uint8Array(scanLimit+1);pdf.set(new TextEncoder().encode("%PDF-1.4"));
  assert.equal(scanKind("图.PDF",pdf),"pdf");
  for(const glyph of ["a","甲","𠀀"])for(const delta of [-1,0,1]){
    const bytes=scanLimit+delta,size=Buffer.byteLength(glyph);
    const body=glyph.repeat(Math.floor(bytes/size))+"x".repeat(bytes%size);
    const parse=()=>readStudyText("页.PDF",body,hash,"scan");
    if(delta>0)assert.throws(parse,/8388609.*8388608.*拆分/);
    else {
      assert.equal(checkPdfBody(body),bytes);
      assert.equal(parse().value.chapters.map(c=>c.body).join(""),body);
    }
    console.log(glyph,bytes,delta>0?"rejected":"exact roundtrip");
  }
  const raw=scanResult(["x".repeat(scanLimit-2),"", "y"],1,[2],true);
  const corrected=raw.review.map(r=>r.text);
  assert.equal(checkPdfBody(joinStudyPages(corrected)),scanLimit);
  corrected[2]+="甲";assert.throws(()=>checkPdfBody(joinStudyPages(corrected)),/8388611/);
  corrected[2]="y";assert.equal(checkPdfBody(joinStudyPages(corrected)),scanLimit);
});
