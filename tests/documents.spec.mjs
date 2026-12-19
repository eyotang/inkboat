import { test } from "node:test";
import assert from "node:assert/strict";
import { readDocument } from "../src/exchange/documents.ts";
import { zipSync } from "../vendor/codec.mjs";
const bytes = (s) => new TextEncoder().encode(s);
const zip = (files) =>
  zipSync(
    Object.fromEntries(Object.entries(files).map(([k, v]) => [k, bytes(v)])),
    { level: 6 },
  );
test("DOCX 段落、分割文字、实体、换行与分章", () => {
  const doc = zip({
    "word/document.xml":
      "<w:document><w:body><w:p><w:r><w:t>第一章 风</w:t></w:r></w:p><w:p><w:r><w:t>船&amp;</w:t><w:t>海</w:t><w:br/><w:t>归</w:t></w:r></w:p><w:p><w:t>第二章 雨</w:t></w:p></w:body></w:document>",
  });
  const book = readDocument("合成.docx", doc);
  assert.equal(book.name, "合成");
  assert.deepEqual(
    book.chapters.map((x) => x.body),
    ["第一章 风\n船&海\n归\n", "第二章 雨"],
  );
});
test("EPUB 按 spine 读取，路径解码、禁止脚本与缺章保护", () => {
  const files = {
    "META-INF/container.xml": '<rootfile full-path="O/book.opf"/>',
    "O/book.opf":
      '<manifest><item id="b" href="B.xhtml"/><item id="a" href="A%201.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine>',
    "O/B.xhtml": "<body><h2>第二章</h2><p>末</p></body>",
    "O/A 1.xhtml":
      "<body><h2>第一章</h2><script>废</script><p>&#x6D77;</p></body>",
  };
  assert.deepEqual(
    readDocument("合成.epub", zip(files)).chapters.map((x) => x.body),
    ["第一章\n海\n", "第二章\n末"],
  );
  delete files["O/B.xhtml"];
  assert.throws(() => readDocument("缺章.epub", zip(files)));
});
test("Markdown 保留源文，拒绝损坏附件和错误编码", () => {
  const md = "# 渡口\n**合成**";
  assert.equal(readDocument("合成.md", bytes(md)).chapters[0].body, md);
  for (const ext of ["doc", "docx", "epub", "txt"])
    assert.throws(() => readDocument("损坏." + ext, Uint8Array.of(255)));
});
test("EPUB 路径仅接受包内安全引用，拒绝路径穿越、绝对路径、外链与编码分隔符形成的越界", () => {
  for (const path of [
    "../a",
    "%2e%2e/a",
    "%2Ffoo",
    "https://example.invalid/a",
    "a%5Cb",
    "a%00b",
  ]) {
    const files = {
      "META-INF/container.xml": '<rootfile full-path="OPS/book.opf"/>',
      "OPS/book.opf":
        '<manifest><item id="a" href="' +
        path +
        '"/></manifest><spine><itemref idref="a"/></spine>',
      "OPS/a": "<body>甲</body>",
    };
    assert.throws(() => readDocument("合成.epub", zip(files)), /非法文档路径/);
  }
});
