import { test, expect } from "nsh/test";
import { initial, book, decode } from "../../src/core/library";
import { draftRef } from "../../src/core/drafts";
import {
  materialText,
  materialReferences,
  prepareMaterial,
} from "../../src/core/materials";
import type { Run } from "../../src/core/writing";
import type { Session } from "../../src/state/session";
import { materialBatch } from "../../src/state/materialBatch";
function rejects(run: () => unknown) {
  let caught = false;
  try {
    run();
  } catch {
    caught = true;
  }
  expect(caught).toBe(true);
}
function fixture() {
  const library = initial(),
    owner = library.books[0];
  library.books.push({ ...book(2), localBookId: 2 });
  library.lastBookId = 2;
  owner.cards.push({
    kind: "角色",
    title: "乔",
    content: "",
    removed: false,
    referenceId: 8,
    character: { group: "故人", age: "21" },
  });
  owner.materials = {
    groups: [{ entity: "character", id: 11, title: "同伴" }],
  };
  let writes = 0,
    verified = 0,
    allowed = true;
  const session = {
    ready: () => true,
    failed: () => false,
    b: () => library.books[library.index],
    edit: (fn: () => void) => {
      writes++;
      fn();
    },
    provenance: {
      allowed: () => allowed,
      updateGroup: (
        book: typeof owner,
        c: (typeof owner.cards)[number],
        fn: () => void,
      ) => {
        expect(book).toBe(owner);
        expect(c).toBe(owner.cards[0]);
        verified++;
        fn();
      },
    },
  } as unknown as Session;
  const path: Run[] = [];
  function add(time: number, args: object, thread = "A", onPath = true) {
    const read = {
      call: { name: "read_references", args: {} },
      result: materialReferences(owner, owner.cards),
    };
    const material = prepareMaterial(owner, owner.cards, args, [read]);
    const run: Run = {
      model: "fixture",
      time,
      task: "写作对话",
      turn: { material, thread, question: "创作资料" },
      output: materialText(material),
      applied: false,
      inputTokens: 1,
      outputTokens: 1,
    };
    owner.runs.unshift(run);
    if (onPath) path.unshift(run);
    return run;
  }
  const id = (r: Run) => draftRef(owner, r)!.draftId;
  const batch = (ids?: string[]) => materialBatch(session, path, "A", ids);
  return {
    batch,
    add,
    library,
    owner,
    id,
    writes: () => writes,
    verified: () => verified,
    block: () => (allowed = false),
  };
}
const character = {
  entity: "character",
  targetId: "8",
  fields: { age: "22", groupId: "11" },
};
const outline = {
  entity: "outline",
  fields: { title: "序章", content: "夜航" },
};
test("批量只采用本路径同会话待审项，按时间一次写入，保持原始引用并核对来源", () => {
  const f = fixture(),
    actor = f.owner.cards[0];
  const a = f.add(10, character),
    b = f.add(20, outline);
  const c = f.add(30, outline, "B"),
    d = f.add(40, outline, "A", false),
    e = f.add(50, outline);
  e.turn!.material!.declined = true;
  const submitted = f.batch([f.id(b), f.id(a)]);
  expect(submitted.items.length).toBe(2);
  expect(submitted.items[0].id).toBe(f.id(a));
  expect(submitted.items[1].detail).toBe(b.output);
  expect(f.writes()).toBe(0);
  expect(
    submitted
      .apply()
      .map((x) => x.title)
      .join(","),
  ).toBe("乔,序章");
  expect(f.writes()).toBe(1);
  expect(f.verified()).toBe(1);
  expect(f.owner.cards[0]).toBe(actor);
  expect(actor.character!.age).toBe("22");
  expect(actor.character!.group).toBe("同伴");
  expect(a.applied && b.applied).toBe(true);
  expect(c.applied || d.applied || e.applied).toBe(false);
  expect(f.batch().items.length).toBe(0);
  rejects(submitted.apply);
  rejects(() => f.batch([f.id(a)]));
  expect(decode(JSON.stringify(f.library)).books[0].cards.length).toBe(2);
});
test("任一项冲突阻止整批，重复编号、缺项、跨线程与非当前分支均拒绝", () => {
  const f = fixture();
  const first = f.add(20, character),
    second = f.add(30, character);
  const elsewhere = f.add(40, outline, "B"),
    hidden = f.add(50, outline, "A", false);
  for (const ids of [
    [],
    ["missing"],
    [f.id(first), f.id(first)],
    [f.id(elsewhere)],
    [f.id(hidden)],
  ])
    rejects(() => f.batch(ids));
  const snapshot = JSON.stringify(f.library);
  rejects(f.batch().apply);
  expect(JSON.stringify(f.library)).toBe(snapshot);
  expect(f.writes()).toBe(0);
  expect(first.applied || second.applied).toBe(false);
  expect(f.batch([f.id(first)]).apply().length).toBe(1);
  rejects(f.batch([f.id(second)]).apply);
});
test("切书、内容变更、撤回授权或候选变化后不批量采用", () => {
  for (const event of [
    "owner",
    "content",
    "consent",
    "draft",
    "removed",
    "collision",
  ]) {
    const f = fixture();
    f.add(10, outline);
    const last = f.add(20, character),
      batch = f.batch();
    if (event === "owner") f.library.index = 1;
    if (event === "content") f.owner.cards[0].character!.age = "25";
    if (event === "consent") f.block();
    if (event === "draft") last.turn!.material!.fields.age = "26";
    if (event === "removed") last.turn!.removed = true;
    if (event === "collision") f.add(20, outline, "B");
    const snapshot = JSON.stringify(f.library);
    rejects(batch.apply);
    expect(JSON.stringify(f.library)).toBe(snapshot);
    expect(f.writes()).toBe(0);
  }
});
