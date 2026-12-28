import test from "node:test";
import assert from "node:assert/strict";
import {book} from "../src/core/library.ts";
import {studyImportSummary} from "../src/core/studyImport.ts";
test("同一项目首建后续用不再声称创建",()=>{
  const owner=book(1);
  const summary=(state,reused)=>studyImportSummary(owner,state,reused);
  assert.equal(summary("待拆解",false).stage,"项目已创建");
  for (const state of ["待拆解","拆解中","已完成","失败"]) {
    const r=summary(state,true);
    assert.doesNotMatch(r.stage+r.description,/项目已创建/);
    if(state==="拆解中")assert.equal(r.progress,state);
  }
  assert.equal(summary("待拆解",true).stage,"沿用已有项目");
  assert.equal(summary("待拆解",false).stage,"项目已创建");
});
