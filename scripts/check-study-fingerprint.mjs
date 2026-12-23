import { referenceRoot } from "./reference-root.mjs";
import { zipSync } from "../vendor/codec.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import { fileFingerprint } from "../src/core/studyFingerprint.ts";
import { readStudyDocument, readDocument } from "../src/exchange/documents.ts";
import { studyHash } from "../src/exchange/breakdown.ts";

const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (path) =>
  execFileSync(
    "git",
    [
      "-C",
      referenceRoot,
      "show",
      rev + ":src/writing-service/" + path + ".ts",
    ],
    { encoding: "utf8" },
  );
const doc = source("document-text"),
  book = source("reference-book"),
  worker = source("reference-import.worker");
const projection = [
  doc.slice(doc.indexOf("const SIG_EOCD"), doc.indexOf("const tidy =")),
  doc.slice(
    doc.indexOf("export function htmlToText"),
    doc.indexOf("/** Markdown："),
  ),
  doc.slice(doc.indexOf("const tidy ="), doc.indexOf("/** HTML 转文字")),
  doc.slice(
    doc.indexOf("export function markdownToText"),
    doc.indexOf("/** 按扩展名"),
  ),
  book.slice(
    book.indexOf("const SPLIT_ABOVE"),
    book.indexOf("export const readTextFile"),
  ),
  book.slice(
    book.indexOf("export const textFingerprint"),
    book.indexOf("export const looksLikeBook"),
  ),
  worker.slice(
    worker.indexOf("const chapterHash"),
    worker.indexOf("/** 文件指纹"),
  ),
  ";({openZip,docxToText,epubToText,markdownToText,parseReferenceBook,textFingerprint,chapterHash})",
]
  .join("\n")
  .replaceAll("export ", "");
const ref = runInNewContext(stripTypeScriptTypes(projection), {
  stripControlChars: (s) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ""),
  crypto: webcrypto,
  TextEncoder,
  TextDecoder,
  ReadableStream,
  DecompressionStream,
});
const bodies = [];
function checkChapters(name, bytes, parsed) {
  const { value, fingerprint } = readStudyDocument(name, bytes, studyHash);
  assert.equal(value.name, parsed.title);
  assert.equal(value.chapters.length, parsed.chapters.length);
  for (const [index, c] of value.chapters.entries()) {
    const source = parsed.chapters[index];
    assert.equal(c.title, source.title);
    bodies.push([source.text, c.body]);
  }
  return fingerprint;
}
const samples = [
  "目录\n第一章 舟\n第二章 月\n第一卷 河\n第一章 舟\n  浪花  \n\n　星光　\n第二章 月\n灯塔",
  "第一章\n第一章\n新月\n第二卷\n渡口\n第二章\n南岸",
  "第一章 江上\n一叶舟\n第二章\n离岸",
  "第一卷 风\n第一章 来信\n行舟\n第二卷 雨\n第一章 沉船\n旧案",
  "目录\n第一章\n第二章\n第一章\n回声\n第二章\n远去",
  "正文 第三章：夜\n追风\n番外 一\n归途",
  "Chapter IV Tide\n潮水\nChapter V Dawn\n破晓",
  "序言\n𠀀字\r\n第1回\n新月",
  "> 第一章 来信\n船**娘**\n[渡口](boat)\n---\n第二章\n![](x)航行",
  "# 第一章 流水\n___\n\n\n**晚霞**\n## 第二章 归程\n`河岸`",
  ...[
    1499, 1500, 1501, 4999, 5000, 5001, 19999, 20000, 20001, 30000, 30001,
    40002,
  ].flatMap((n) => [
    "灯".repeat(n),
    "舟".repeat(n) + "\n第一章\n江",
    "第一章\n" + "潮".repeat(n) + "\n一\n二",
  ]),
];
for (const ext of ["txt", "md"]) {
  for (const raw of samples) {
    const name = "《夜航》（校对版）." + ext;
    const input = ext === "md" ? ref.markdownToText(raw) : raw;
    const parsed = ref.parseReferenceBook(input, name);
    const candidate = readDocument(name, new TextEncoder().encode(raw));
    const actual = fileFingerprint(candidate, name, studyHash);
    assert.equal(actual.sourceHash, await ref.textFingerprint(input));
    assert.equal(
      actual.normalizedHashV2,
      await ref.chapterHash(parsed.chapters),
    );
    assert.equal(candidate.chapters.map((c) => c.body).join(""), raw);
    const study = checkChapters(name, new TextEncoder().encode(raw), parsed);
    assert.equal(study.sourceHash, actual.sourceHash);
    assert.equal(study.normalizedHashV2, actual.normalizedHashV2);
  }
  console.log(
    "PASS",
    rev,
    ext,
    samples.length,
    "book and chapter titles, both hashes and verbatim writing attachment",
  );
}
for (const ext of ["docx", "epub"]) {
  let count = 0;
  for (const level of [0, 6])
    for (const part of [
      "&ldquo;风&rdquo;&hellip;",
      "&#x20000;&emsp;日",
      "&amp;lt;&gt;",
      "&mdash;&nbsp;&ndash;",
      " a\r\nb  ",
      "船".repeat(30001),
    ])
      for (const spine of [true, false]) {
        const files =
          ext === "docx"
            ? {
                "word/document.xml":
                  "<w:body><w:p><w:t>第一章 风</w:t></w:p><w:p><w:t>" +
                  part +
                  "</w:t><w:tab/><w:t>帆</w:t><w:delText>旧</w:delText>" +
                  (spine ? "<w:cr/>" : "<w:br/>") +
                  "<w:t>雨</w:t></w:p><w:p/><w:p/><w:p><w:t>第二章 江</w:t></w:p><w:p><w:t>海</w:t></w:p></w:body>",
              }
            : {
                "META-INF/container.xml":
                  '<rootfile full-path="O/P/book.opf"/>',
                "O/P/book.opf":
                  '<manifest><item id="b" media-type="text/html" href="../B.html"/><item id="a" media-type="application/xhtml+xml" href="../A%201.xhtml#p"/><item id="i" media-type="image/png" href="c.png"/></manifest>' +
                  (spine
                    ? '<spine><itemref idref="a"/><itemref idref="i"/><itemref idref="b" linear="no"/></spine>'
                    : ""),
                "O/P/c.png": "封面",
                "O/B.html":
                  "<head>忽略</head><h2>第二章 江</h2><figure>归<figcaption>岸</figcaption></figure><blockquote>泊</blockquote>",
                "O/A 1.xhtml":
                  "<body><title>忽略</title><h1>第一章 风</h1><table><tr>" +
                  part +
                  "</tr><tr>水</tr></table></body>",
              };
        const bytes = zipSync(
          Object.fromEntries(
            Object.entries(files).map(([k, v]) => [
              k,
              new TextEncoder().encode(v),
            ]),
          ),
          { level },
        );
        const zip = await ref.openZip(bytes.slice().buffer);
        const raw =
          ext === "docx"
            ? ref.docxToText(await zip.text("word/document.xml"))
            : await ref.epubToText(zip);
        const name = "渡口." + ext;
        const book = readDocument(name, bytes, "study");
        const actual = fileFingerprint(book, name, studyHash);
        assert.equal(book.chapters.map((c) => c.body).join(""), raw);
        assert.equal(actual.sourceHash, await ref.textFingerprint(raw));
        assert.equal(
          actual.normalizedHashV2,
          await ref.chapterHash(ref.parseReferenceBook(raw, name).chapters),
        );
        const study = checkChapters(
          name,
          bytes,
          ref.parseReferenceBook(raw, name),
        );
        assert.equal(study.sourceHash, actual.sourceHash);
        assert.equal(study.normalizedHashV2, actual.normalizedHashV2);
        count++;
      }
  console.log(
    "PASS",
    rev,
    ext,
    count,
    "extracted text, source and normalized chapter hashes",
  );
}

// Run the pinned native paragraph projection on each worker-produced chapter.
// Delimit with NUL, which is removed by the reference parser.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const native = execFileSync(
  "git",
  ["-C", referenceRoot, "show", rev + ":src-tauri/src/reference_import.rs"],
  { encoding: "utf8" },
);
const projectionRust = native.match(
  /let paragraphs: Vec<&str> = text[\s\S]*?let body = paragraphs.join\("\\n"\);/,
)?.[0];
assert.ok(projectionRust);
const dir = mkdtempSync(join(tmpdir(), "inkboat-paragraphs-"));
try {
  const src = join(dir, "paragraphs.rs"),
    out = join(dir, "paragraphs");
  writeFileSync(
    src,
    `fn main(){let raw=std::io::read_to_string(std::io::stdin()).unwrap();
 for text in raw.split_terminator('\\0'){ ${projectionRust} print!("{}\\0",body); }}`,
  );
  execFileSync("rustc", ["--edition=2021", src, "-o", out]);
  const input = bodies.map(([original]) => original + "\0").join("");
  const result = execFileSync(out, [], {
    input,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).split("\0");
  assert.equal(result.pop(), "");
  assert.equal(result.length, bodies.length);
  result.forEach((body, i) => assert.equal(body, bodies[i][1]));
  console.log(
    "PASS",
    rev,
    bodies.length,
    "chapter bodies compared to reference_import.rs",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Also compare a repair of an existing catalog, including old headings that
// were accidentally stored in the preceding paragraph.
import { prepareRepair } from "../src/core/studyRepair.ts";
import {
  book as makeBook,
  chapter as makeChapter,
} from "../src/core/library.ts";
import { newStudyProject } from "../src/core/studyCheckpoint.ts";
import { paragraphs } from "../src/core/analysis.ts";
let reused = 0,
  created = 0;
const headings = [
  "第二章 谁在岸上？",
  "第2章：停船！",
  "第三回 归来，归来",
  "第三章里，他回来了。",
  "楔子",
  "Chapter IV — Return!",
  "第四章 空章\n第四章 空章",
  "第五章\n第六章",
  "第五章：等一等……",
  "第九节（上）",
  "正文卷 第八章 离岸",
  "第一卷 雾港\n第七章 不见了！",
];
for (let i = 0; i < 512; i++) {
  const owner = makeBook(1);
  owner.name = "白露渡";
  owner.studySource = true;
  owner.studyProject = { ...newStudyProject(), legacyParser: true };
  owner.chapters = Array.from({ length: 2 + (i % 13) }, (_, n) => ({
    ...makeChapter(n + 1),
    studyChapterId: -1 - n,
    title:
      n === 0 && i % 7 === 0
        ? "目录"
        : n % 3 === 2
          ? "尾声"
          : "第" + (n + 1) + "章 守望",
    body:
      n % 3 === 2
        ? "再见"
        : "渡船回来了。".repeat(n === 0 && i % 11 === 0 ? 5300 : (i % 55) + 1) +
          "\n" +
          headings[(i + n) % headings.length] +
          "\n  钟声🌙  ",
  }));
  const input = owner.chapters
    .map((c) => c.title + "\n" + paragraphs(c.body).join("\n") + "\n")
    .join("\n");
  const expected = ref.parseReferenceBook(input, owner.name + ".txt");
  const gen = prepareRepair(owner, studyHash, new Set());
  let step = gen.next();
  while (!step.done) step = gen.next();
  const result = step.value;
  assert.equal(result.chapters.length, expected.chapters.length);
  assert.equal(
    JSON.stringify(result.studyProject.importNotes),
    JSON.stringify(expected.warnings),
  );
  assert.equal(
    result.studyProject.fingerprint.normalizedHashV2,
    await ref.chapterHash(expected.chapters),
  );
  const remaining = new Set(owner.chapters);
  for (const [idx, c] of result.chapters.entries()) {
    const prev = expected.chapters[idx],
      body = paragraphs(prev.text).join("\n");
    assert.equal(c.title, prev.title);
    assert.equal(paragraphs(c.body).join("\n"), body);
    const old = [...remaining].find(
      (x) => x.title === prev.title && paragraphs(x.body).join("\n") === body,
    );
    if (old) {
      assert.equal(c, old);
      remaining.delete(old);
      reused++;
    } else {
      assert.ok(!owner.chapters.includes(c));
      assert.equal(c.body, body);
      created++;
    }
  }
}
console.log(
  "PASS 512 repaired catalogs vs reference-book.ts and reference-import.worker.ts",
  reused,
  "reused",
  created,
  "new",
);
