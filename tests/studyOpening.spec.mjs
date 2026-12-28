import test from "node:test";
import assert from "node:assert/strict";
import {referenceSections} from "../src/core/referenceText.ts";
const rows = text => referenceSections(text).map(x=>[x.title,x.text]);
test("PDF radical is matched without changing source",()=>{
  assert.deepEqual(rows("第⼀章 清晨\n⽂ 字 层\n第二章\n风"),[["第⼀章 清晨","⽂ 字 层"],["第二章","风"]]);
});
test("unheaded text stays in place regardless of length or volume",()=>{
  for(const n of [1,1499,1500,1501]){
    const s="甲".repeat(n);
    assert.deepEqual(rows(s+"\n第二章\n乙"),[["开篇",s],["第二章","乙"]]);
  }
  assert.deepEqual(rows("前\n第一卷\n卷首语\n第一章\n甲\n第二卷\n乙引\n第二章\n乙"),[["开篇","前"],["开篇","卷首语"],["第一章","甲"],["开篇","乙引"],["第二章","乙"]]);
});
test("scan cuts preserve exact source around both size thresholds",()=>{
  for(const size of [5000,20000]) for(const delta of [-1,0,1]) {
    for(const join of ["","\n","\n\n\n"]) {
      const title=size===5000?"":"第⼀章 晨\n";
      const body="海".repeat(size+delta)+join+"🐳"+"潮".repeat(size)+"　 ";
      const parts=referenceSections(title+body,true);
      assert.equal(parts.map(p=>p.text).join(""),body);
      assert.ok(parts.every(p=>p.text.trim() && p.text.replace(/\s/g,"").length<=size && !/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(p.text)));
      if(title) assert.equal(parts[0].title,title.trim());
    }
  }
});
