import test from "node:test";
import assert from "node:assert/strict";
import { validateCards } from "../src/core/cards.ts";
import { connect, diagram, linked } from "../src/core/relations.ts";
test("同名、改名、换序、废稿与恢复保持节点身份，拒绝孤边和重复编号", () => {
  const cards = [1, 2, 3].map(() => ({
    kind: "角色",
    title: "同名",
    removed: false,
    content: "",
  }));
  const [a, b, c] = cards;
  connect(cards, a, b, "同门");
  connect(cards, a, b, "重复");
  connect(cards, a, c, "同事");
  c.title = "改名";
  cards.reverse();
  validateCards(cards);
  assert.equal(diagram(cards).edges.length, 2);
  b.removed = true;
  assert.deepEqual(
    diagram(cards.filter((x) => !x.removed)).edges.map((x) => x.label),
    ["同事"],
  );
  b.removed = false;
  assert.equal(linked(a, b).label, "同门");
  assert.equal(linked(a, c).label, "同事");
  assert.throws(() => validateCards([a, c]), /关系/);
  assert.throws(() => validateCards([...cards, { ...c }]), /节点/);
});
