import test from "node:test";
import assert from "node:assert/strict";
import { saveEvents, timelineCards } from "../src/exchange/timeline.ts";
function fixture() {
  const doc = {};
  let n = 100;
  const cards = ["出航", "遇雾", "靠岸", "下船"].map((title, i) => ({
    kind: "时间线",
    title,
    node: i + 1,
    content: "",
    removed: false,
  }));
  cards[0].links = [
    { to: 2, label: "伏笔" },
    { to: 3, label: "结局" },
  ];
  saveEvents(doc, "1", cards, false, () => ++n);
  return doc;
}
test("时间线标签跟随重排、重编号后的端点", () => {
  const d = fixture();
  const [a, b, c] = d.timelineEvents;
  b.id = 501;
  c.id = 502;
  a.relatedEventIds = ["502", "501"];
  assert.deepEqual(timelineCards(d, "1", 0)[0].links, [
    { to: 3, label: "结局" },
    { to: 2, label: "伏笔" },
  ]);
});
test("替换、重复、伪造时间线端点拒绝载入", () => {
  for (const edit of [
    (a, b, c, x) => (a.relatedEventIds[0] = String(x.id)),
    (a, b, c) => (b.inkboatEventKey = c.inkboatEventKey),
    (a) => (a.relatedEventIds[0] = a.relatedEventIds[1]),
    (a) => (a.inkboatLinkTargets[0] = []),
  ]) {
    const d = fixture();
    edit(...d.timelineEvents);
    assert.throws(() => timelineCards(d, "1", 0), /时间线连线端点/);
  }
});
test("无目标标识旧包按原顺序读取", () => {
  const d = fixture();
  for (const r of d.timelineEvents) {
    delete r.inkboatEventKey;
    delete r.inkboatLinkTargets;
  }
  assert.deepEqual(timelineCards(d, "1", 0)[0].links, [
    { to: 2, label: "伏笔" },
    { to: 3, label: "结局" },
  ]);
});
test("局部映射缺失不按位置猜配，旧版已追加数据也禁止重导固化", () => {
  for (const mode of ["swap", "other"]) {
    const d = fixture();
    const cards = timelineCards(d, "1", 0);
    const a = d.timelineEvents[0];
    delete a.inkboatLinkTargets;
    if (mode === "swap") a.relatedEventIds.reverse();
    else a.relatedEventIds[0] = String(d.timelineEvents[3].id);
    const before = JSON.stringify(d);
    assert.throws(() => timelineCards(d, "1", 0), /映射不完整/);
    assert.throws(
      () => saveEvents(d, "1", cards, true, () => 900),
      /映射不完整/,
    );
    assert.equal(JSON.stringify(d), before);
  }
});
