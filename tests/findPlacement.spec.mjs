import { test } from "node:test";
import assert from "node:assert/strict";
import { avoidMatch, matchScroll } from "../src/core/findPlacement.ts";
const panel = { left: 900, top: 100, width: 480, height: 204 };
const frame = { width: 1512, height: 875 };
const line = { left: 920, top: 108, width: 32, height: 29 };
test("中段匹配优先滚动正文到可见区域，不相交时保留原滚动", () => {
  const hit = { ...line, top: 480, height: 24 };
  const pane = { top: 194, height: 634, scroll: 900, limit: 1800 };
  const popup = { ...panel, height: 480 };
  const down = matchScroll(popup, hit, pane);
  assert.equal(hit.top + pane.scroll - down, 696);
  const up = matchScroll({ ...panel, top: 460, height: 390 }, hit, pane);
  assert.equal(hit.top + pane.scroll - up, 311);
  assert.equal(matchScroll(panel, { ...hit, left: 642 }, pane), undefined);
});
test("章首和章尾不能完全露出时让浮窗避开匹配，能露出整行时接受边界值", () => {
  const popup = { ...panel, height: 496 };
  const pane = { top: 194, height: 633, scroll: 0, limit: 2000 };
  assert.equal(matchScroll(popup, { ...line, top: 313 }, pane), undefined);
  assert.equal(matchScroll(popup, { ...line, top: 611 }, pane), 0);
  assert.equal(
    matchScroll(
      { ...popup, top: 400 },
      { ...line, top: 704 },
      { ...pane, scroll: 2000 },
    ),
    undefined,
  );
});
test("窗口在页首，移到命中行下方。靠近侧边时选择横向短移", () => {
  assert.deepEqual(avoidMatch(panel, line, frame), { x: 900, y: 145 });
  assert.deepEqual(avoidMatch(panel, { ...line, left: 893, top: 199 }, frame), {
    x: 933,
    y: 100,
  });
});
test("命中完全可见时不移动，超小屏幕不强推到窗口外", () => {
  assert.equal(avoidMatch(panel, { ...line, top: 330 }, frame), undefined);
  assert.equal(avoidMatch(panel, { ...line, left: 410 }, frame), undefined);
  assert.equal(
    avoidMatch(
      { ...panel, left: 10, top: 10 },
      { ...line, left: 120 },
      { width: 500, height: 226 },
    ),
    undefined,
  );
});
