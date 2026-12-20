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
