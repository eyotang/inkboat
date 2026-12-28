import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {inspectStudy,stageStudySource} from "../src/core/studyImport.ts";
import {readStudyText} from "../src/exchange/documents.ts";
test("校对后仅唯一同源逐章一致可续用，歧义不按进度取舍",()=>{
  const hash=s=>createHash("sha256").update(s).digest("hex");
  const text="第一章 渡口\n江水\n第二章 回声\n晚霞";
  const parse=()=>readStudyText("江上.pdf",text,hash,"scan");
  const {value,fingerprint}=parse();
  const old=parse().value;
  Array.from(stageStudySource(old,fingerprint));
  const inspect=(books=[old])=>inspectStudy(books,value,fingerprint);
  assert.equal(inspect().existing,old);
  assert.equal(inspect([old,structuredClone(old)]).review.length,2);
  for(const edit of [b=>b.chapters.reverse(),b=>b.chapters[0].body+=" ",b=>b.chapters[0].title+="江",b=>b.chapters[0].volume+="乙"]){
    const changed=structuredClone(old);
    edit(changed);
    assert.equal(inspect([changed]).existing,undefined);
  }
  delete old.studyProject.fingerprint;
  assert.deepEqual(inspect().review,[old]);
});
