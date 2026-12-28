import test from "node:test";
import assert from "node:assert/strict";
import { book, initial, decode } from "../src/core/library.ts";
import { applyMemory, memoryChange } from "../src/core/agentMemory.ts";
import { dueReview, reviewMemory } from "../src/core/memoryReview.ts";

test("定时按作者、书和生效章节整理，重启保留计划，缺失章节不误删",()=>{
  const lib=initial(), first=lib.books[0], second={...book(2),localBookId:2};
  lib.books.push(second);
  function add(owner,scope="book",afterChapterId){
    applyMemory(lib,owner,memoryChange(lib,owner,{scope,content:"海上有雾",afterChapterId},false),()=>crypto.randomUUID());
  }
  add(first);add(first);add(first,"author");add(second);add(first,"book","1");
  const before=JSON.stringify(lib);
  const review=reviewMemory(lib,1,100);
  assert.equal(review.issues.length,1);
  assert.equal(review.issues[0].book,1);
  assert.equal(JSON.stringify(lib),before);
  assert.ok(!JSON.stringify(review).includes("海上"));
  lib.memoryReview=review;
  const loaded=decode(JSON.stringify(lib));
  assert.ok(!dueReview(loaded.memoryReview,3600099));
  assert.ok(dueReview(loaded.memoryReview,3600100));
  delete first.chapters[0].memoryKey;
  assert.ok(reviewMemory(lib,24,200).issues.some(x=>x.reason==="章节缺失"));
  assert.ok(!dueReview(reviewMemory(lib,0,200),1e10));
  lib.memoryReview.hours=2;
  assert.throws(()=>decode(JSON.stringify(lib)),/整理记录/);
});

import {currentIssues} from "../src/core/memoryReview.ts";
test("修复章节或删除重复的另一条后，未改动的旧记录不再误报，定时戳保持不变",()=>{
  const lib=initial(), b=lib.books[0];
  for(const afterChapterId of [undefined,undefined,"1"]){
    applyMemory(lib,b,memoryChange(lib,b,{scope:"book",content:"岛",afterChapterId},false),()=>crypto.randomUUID());
  }
  const anchor=b.chapters[0].memoryKey;
  delete b.chapters[0].memoryKey;
  lib.memoryReview=reviewMemory(lib,1,123);
  assert.equal(currentIssues(lib,b).length,2);
  assert.deepEqual(currentIssues(lib),[]);
  b.chapters[0].memoryKey=anchor;
  const [only]=currentIssues(lib,b);
  assert.equal(only.reason,"重复");
  b.memories=b.memories.filter(m=>m.id===only.id || m.afterChapterKey);
  assert.deepEqual(currentIssues(lib,b),[]);
  assert.equal(lib.memoryReview.checked,123);
});
