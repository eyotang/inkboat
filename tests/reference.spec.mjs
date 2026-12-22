import test from "node:test";
import assert from "node:assert/strict";
import { readDocument } from "../src/exchange/documents.ts";

const utf8 = (s) => new TextEncoder().encode(s);
const prose = "第1章 来信\n甲在渡口等回信。\n第2章 回信\n乙在对岸放下了雨伞。\n第3章 登船\n丙解开了缆绳。";
const names = ["第1章 来信", "第2章 回信", "第3章 登船"];

function check(source, titles, name = "来信.txt", data = utf8(source)) {
  const { chapters } = readDocument(name, data);
  assert.deepEqual(chapters.map(c => c.title), titles);
  assert.equal(chapters.map(c => c.body).join(""), source);
  return chapters;
}

test("同一部小说的中文、Markdown、正文前缀和英文标题，逐字保留原稿", () => {
  check(prose, names);
  check(prose.replace(/^第/gm, "# 第"), names, "来信.md");
  check(prose.replace(/^第/gm, "正文 第"), names);
  check(prose.replace(/第(\d)章/g, "Chapter $1"), ["Chapter 1 来信", "Chapter 2 回信", "Chapter 3 登船"]);
  check("### **番外 一**\r\n前言不搭后语\r\n第一章里，他在下雨。\r\n## Chapter IV\r\n尾", ["番外 一", "Chapter IV"], "来信.markdown");
});

test("卷内重号不合并，空章不计数，保留卷名和跳过的标题原文", () => {
  const blank = prose.replace("乙在对岸放下了雨伞。", "");
  check(blank, [names[0], names[2]]);
  const raw = "第一卷 晨雾\n" + prose + "\n第二卷 夜雨\n" + prose;
  const chapters = check(raw, names.concat(names));
  assert.deepEqual(chapters.map(c => c.volume), [...Array(3).fill("第一卷 晨雾"), ...Array(3).fill("第二卷 夜雨")]);
  assert.ok(chapters[3].body.startsWith("第二卷 夜雨"));
  const titles = check("目录\n第一章 风\n第二章 雨\n第一章 风\n白帆\n第二章 雨\n灯塔\n第三章\n",["第一章 风","第二章 雨"]);
  assert.ok(titles[0].body.includes("白帆") && !titles[0].body.includes("灯塔"));
});

test("带 BOM 的 UTF-16 大小端和 UTF-8 一致，损坏编码不建书", () => {
  const input = prose + "⛵🌊";
  const data = Buffer.from("\ufeff" + input, "utf16le");
  check(input, names, "来信.txt", data);
  check(input, names, "来信.txt", data.swap16());
  for (const broken of [[255,254,65],[254,255,216,0],[255,254,0,0],[255,254,0,216,65,0]])
    assert.throws(() => readDocument("损坏.txt", Uint8Array.from(broken)));
});

test("无题长文按段落分组，超长单章另起续段，断行不拆 emoji 或 CRLF", () => {
  const text = ("雨落在水面。".repeat(200) + "\r\n").repeat(10);
  const pages = check(text, ["第 1 段", "第 2 段", "第 3 段"]);
  assert.equal(pages[0].body, text.slice(0, 1202 * 4));
  const raw = "第一章 海\n" + "甲".repeat(19999) + "🌊" + "乙".repeat(15000) + "\n第二章 风\n归";
  const parts = check(raw, ["第一章 海", "第一章 海（续1）", "第二章 风"]);
  assert.ok(parts.every(p => p.body.isWellFormed() && !p.body.endsWith("\r")));
});

test("TXT 与 Markdown 支持 50 MiB 文件，超过一字节明确拒绝", () => {
  const size = 50 * 1024 * 1024;
  const data = new Uint8Array(size + 1).fill(65);
  for (const ext of ["txt","md"]) {
    const book = readDocument("合成." + ext, data.subarray(0, size));
    assert.equal(book.chapters.reduce((sum,c) => sum + c.body.length, 0), size);
    assert.throws(() => readDocument("过大." + ext, data), /50 MB/);
  }
});

test("拆书共用书架文本解码，GBK、四字节 GB18030 与无 BOM UTF-16 分章一致", () => {
  const txt = "第一章 河\n溪流\n第二章 信\n古字\n第三章 山\n青岩";
  const names = ["第一章 河", "第二章 信", "第三章 山"];
  const gbk = Uint8Array.from([181, 218, 210, 187, 213, 194, 32, 186, 211, 10, 207, 170, 193, 247, 10, 181, 218, 182, 254, 213, 194, 32, 208, 197, 10, 185, 197, 215, 214, 10, 181, 218, 200, 253, 213, 194, 32, 201, 189, 10, 199, 224, 209, 210]);
  for (const ext of ["txt","md","markdown"])
    check(txt,names,"来信."+ext,gbk);
  check(txt.replace("古","𠀀"),names,"来信.txt",Uint8Array.from([181, 218, 210, 187, 213, 194, 32, 186, 211, 10, 207, 170, 193, 247, 10, 181, 218, 182, 254, 213, 194, 32, 208, 197, 10, 149, 50, 130, 54, 215, 214, 10, 181, 218, 200, 253, 213, 194, 32, 201, 189, 10, 199, 224, 209, 210]));
  const le = Buffer.from(txt,"utf16le");
  check(txt,names,"来信.txt",le);
  check(txt,names,"来信.txt",le.swap16());
});
