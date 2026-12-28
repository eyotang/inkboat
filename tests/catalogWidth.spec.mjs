import test from "node:test";
import assert from "node:assert/strict";
import { catalogWidth } from "../src/core/catalogWidth.ts";
import { windowGeometry } from "../src/core/window.ts";

const minimum = windowGeometry({width:1440,height:900},true).minSize.width;
test("tile and floating client constraints", () => {
  assert.equal(minimum,430);
  assert.equal(catalogWidth(480,430),430);
  assert.equal(catalogWidth(430,480),430);
  assert.equal(catalogWidth(480,480),480);
  assert.equal(catalogWidth(430,undefined),430);
  assert.equal(catalogWidth(500,0),500);
});
for (const actual of [430,500,756,1240]) {
  test("desktop content model " + actual, () => {
    const surface = Math.max(minimum,actual);
    for (const parent of [surface, actual, actual-12]) {
      const width=Math.min(parent,catalogWidth(surface,actual));
      const left=56+16+8+12+1;
      const right=width-24-8-12-1;
      assert.ok(right+2<=Math.min(actual,parent));
      assert.ok(right-27-16>=left);
      assert.ok(right-left>=120+8+90);
      assert.ok(width-24-8<=actual);
      console.log({actual,parent,surface,left,right,clearCenter:right-27});
    }
  });
}

// A small work area caps both sizes. In a larger work area a Linux tile
// can shrink below the startup floor without changing that floor.
for (const [width, minimumWidth, launchWidth] of [
  [429, 429, 429],
  [430, 430, 430],
  [431, 430, 431],
  [479, 430, 479],
  [480, 430, 480],
  [481, 430, 480],
  [500, 430, 480],
  [756, 430, 642],
  [1240, 430, 1054],
  [1440, 430, 1224],
]) {
  test("desktop work area and launch geometry " + width, () => {
    const work = { width, height: 900 };
    const linux = windowGeometry(work, true);
    assert.deepEqual(linux.minSize, { width: minimumWidth, height: 360 });
    assert.deepEqual(linux.defaultSize, { width: launchWidth, height: 765 });

    const other = windowGeometry(work, false);
    assert.deepEqual(windowGeometry(work), other);
    assert.deepEqual(other.minSize, { width: Math.min(width, 1100), height: 720 });
    assert.deepEqual(other.defaultSize, {
      width: width === 1440 ? 1224 : Math.min(width, 1100),
      height: 765,
    });
  });
}
