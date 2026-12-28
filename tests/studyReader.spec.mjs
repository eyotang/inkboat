import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readingPassages,
  includesParagraph,
  insightAt,
  insightStart,
} from "../src/core/studyReader.ts";
test("分段与拆书引用编号一致，长段落分块不断开代理对并保留正文", () => {
  const single = "长".repeat(1599) + "🌊" + "云".repeat(13001);
  const rows = readingPassages(" 短句  \r\n\n" + single + "\n  \n尾声");
  assert.ok(rows.length >= 3);
  assert.deepEqual(readingPassages(" \n "), []);
  assert.deepEqual(
    rows.filter((r) => r.number === 2).map((r) => r.part),
    Array.from({ length: rows.length - 2 }, (_, i) => i),
  );
  assert.equal(rows[0].text, " 短句  ");
  assert.equal(rows.at(-1).number, 3);
  assert.equal(
    rows
      .filter((r) => r.number === 2)
      .map((r) => r.text)
      .join(""),
    single,
  );
  for (const row of rows) {
    assert.ok(row.text.length <= 1600 && row.text.isWellFormed());
    assert.equal(
      includesParagraph({ startPara: 2, endPara: 3 }, row.number),
      row.number >= 2,
    );
  }
});

test("节点首个独占段可跨页，完全重合的节点不定位到其他节点的原文", () => {
  const nodes = [
    { id: 1, startPara: 17, endPara: 18 },
    { id: 2, startPara: 11, endPara: 16 },
    { id: 3, startPara: 11, endPara: 20 },
    { id: 4, startPara: 13, endPara: 17 },
  ];
  assert.equal(insightAt(nodes, 17).id, 1);
  assert.equal(insightStart(nodes, 3), 19);
  assert.equal(insightStart(nodes, 4), undefined);
});
test("blank lines affect only display spacing, not analysis numbers",()=>{
  const rows=readingPassages("等\n别走\n\n我在\n\n\n尾");
  assert.deepEqual(rows.map(r=>[r.number,r.blankBefore]),[[1,0],[2,0],[3,1],[4,2]]);
});
test("display keeps source indentation and blank edges without synthetic text",()=>{
  const lines=["甲","  乙","　丙","　　　丁  ","  ABC","　ABC","  "+"风".repeat(1597)+"🐳  "];
  const rows=readingPassages("\n\n"+lines.join("\n")+"\n\n");
  assert.equal(rows[0].blankBefore,2);
  assert.equal(rows.at(-1).blankAfter,2);
  lines.forEach((text,i)=>assert.equal(rows.filter(r=>r.number===i+1).map(r=>r.text).join(""),text));
});
