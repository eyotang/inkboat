import test from "node:test";
import assert from "node:assert/strict";
import {windowGeometry} from "../src/core/window.ts";
test("Linux desktop accepts a 430 point tile after a larger launch",()=>{
  const work={width:1440,height:900};
  const g=windowGeometry(work,true);
  assert.deepEqual(g.defaultSize,{width:1224,height:765});
  assert.deepEqual(g.minSize,{width:430,height:360});
  assert.deepEqual(windowGeometry(work).minSize,{width:1100,height:720});
  assert.equal(windowGeometry({width:400,height:850},true).minSize.width,400);
  assert.equal(windowGeometry({width:500,height:850},true).defaultSize.width,480);
});
