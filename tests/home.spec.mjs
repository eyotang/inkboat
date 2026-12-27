import test from "node:test";
import assert from "node:assert/strict";
import { initial, book, decode } from "../src/core/library.ts";
import { plan } from "../src/core/plans.ts";
import { identify, appendLibrary } from "../src/core/identity.ts";
import { recycle, bringBack } from "../src/core/catalog.ts";
import { homeItems, paletteResults } from "../src/core/palette.ts";
function pair() {
  const l = initial();
  l.books.push({ ...book(2), name: "归航" });
  identify(l);
  l.books[0].plans.push({
    ...plan(),
    created: true,
    resultBookId: l.books[1].localBookId,
  });
  return l;
}
test("同号方案追加两批，重开后各自指向该批新书，回收和恢复不串书", () => {
  const l = pair(),
    add = pair();
  recycle(add, add.books[1]);
  appendLibrary(l, add);
  appendLibrary(l, pair());
  const merged = decode(JSON.stringify(l));
  assert.equal(merged.books[0].plans[0].resultBookId, 2);
  assert.equal(
    merged.books[2].plans[0].resultBookId,
    merged.trash[0].book.localBookId,
  );
  assert.equal(
    merged.books[3].plans[0].resultBookId,
    merged.books[4].localBookId,
  );
  const owner = merged.books[2];
  bringBack(merged, 0);
  assert.equal(owner.plans[0].resultBookId, merged.books[1].localBookId);
});
test("缺书、重号和无编号的旧建书方案均不猜目标，追加合并也不绑定同号书", () => {
  for (const testCase of ["缺", "重", "旧", "自行"]) {
    const l = pair();
    const row = l.books[0].plans[0];
    if (testCase === "缺") l.books.pop();
    if (testCase === "重") l.books.push({ ...book(3), localBookId: 2 });
    if (testCase === "旧") delete row.resultBookId;
    if (testCase === "自行") row.resultBookId = 1;
    const dest = pair();
    appendLibrary(dest, decode(JSON.stringify(l)));
    assert.equal(dest.books[2].plans[0].resultBookId, undefined);
    assert.equal(dest.books[0].plans[0].resultBookId, 2);
  }
});
test("菜单定义均可搜索，旧库不隐藏首页，非法字段不会被静默接受", () => {
  const l = pair();
  delete l.preferences.hiddenHome;
  assert.deepEqual(decode(JSON.stringify(l)).preferences.hiddenHome, []);
  assert.equal(new Set(homeItems).size, homeItems.length);
  for (const name of homeItems)
    assert.ok(paletteResults([], name).some((r) => r.feature === name));
  l.preferences.hiddenHome = ["没有对应页面"];
  assert.throws(() => decode(JSON.stringify(l)));
  l.preferences.hiddenHome = [];
  l.books[0].plans[0].created = false;
  assert.throws(() => decode(JSON.stringify(l)));
});

import { windowGeometry } from "../src/core/window.ts";
import { recentBooks } from "../src/core/catalog.ts";
test("首次窗口取可用屏幕 85%，保留下限、上限和小屏回退", () => {
  const fit = (width, height) => windowGeometry({ width, height }).defaultSize;
  assert.deepEqual(fit(1512, 930), { width: 1285, height: 790 });
  assert.deepEqual(fit(1280, 800), { width: 1100, height: 720 });
  assert.deepEqual(fit(2560, 1630), { width: 1440, height: 960 });
  assert.deepEqual(fit(990, 688), { width: 990, height: 688 });
});
test("书架只展示最近两部，比较章节编辑和资料更新时间，平手时保留原书架顺序", () => {
  const l = pair();
  l.books.push(book(3));
  l.books[1].chapters[0].edited = 120;
  l.books[2].profile = { created: 140, updated: 0 };
  assert.deepEqual(
    recentBooks(l).map((b) => b.index),
    [2, 1],
  );
  l.index = 2;
  l.books[0].chapters[0].edited = 140;
  assert.deepEqual(
    recentBooks(l).map((b) => b.index),
    [0, 2],
  );
  assert.equal(l.index, 2);
});

test("Linux 的初始高度为桌面栏留空，平铺可小于 720 点", () => {
  const geometry = windowGeometry({width:1280, height:720}, true);
  assert.equal(geometry.defaultSize.height, 612);
  assert.ok(geometry.minSize.height <= 360);
  assert.ok(geometry.minSize.width <= 480);
  assert.equal(windowGeometry({width:1280,height:720}).minSize.height, 720);
});
