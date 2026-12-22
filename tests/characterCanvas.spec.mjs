import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { materialReferences } from "../src/core/materials.ts";
import {
  actorNodes,
  actorPosition,
  actorEdges,
  actorEdgeStamp,
  connectActors,
  editActorEdge,
  eraseActorEdge,
  addActor,
  moveActor,
  actorAt,
  actorFrame,
  actorPort,
  actorCurve,
  initialActorFrame,
  resizeActorFrame,
  actorHeight,
  actorWidth,
} from "../src/core/characterCanvas.ts";
import {
  nearCurve,
  project,
  unproject,
  zoomAt,
} from "../src/core/storyCanvas.ts";
import { parseBookJson, exportBookJson } from "../src/exchange/bookTransfer.ts";
import {
  importArchive,
  exportArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const source = () => ({
  version: 1,
  book: { id: 7, title: "雾港" },
  volumes: [{ id: 201, bookId: "7", title: "回航" }],
  chapters: [
    {
      id: 301,
      bookId: "7",
      volumeId: "201",
      title: "潮汐",
      textContent: "旧船靠岸",
    },
  ],
  reference: {
    characters: [
      { id: 121, bookId: "7", name: "阿青", role: 0, sortNo: 1 },
      { id: 122, bookId: "7", name: "阿青", role: 2, sortNo: 2 },
    ],
    characterCanvasPositions: {
      121: { x: -15, y: 50, extra: "保留" },
      122: { x: 123, y: 560 },
      1: { x: 25, y: 32 },
    },
    characterRelations: [
      {
        id: 211,
        bookId: "7",
        fromId: 121,
        toId: 122,
        relationType: "family",
        label: "兄妹",
        inkboatReverseLabel: "家人",
        custom: { k: 7 },
      },
    ],
  },
});
const load = () => parseBookJson(JSON.stringify(source())).book;
const read = (b) => JSON.parse(materialReferences(b, b.cards));
const table = (archive) =>
  JSON.parse(
    new TextDecoder().decode(unpack(archive).files["idb/reference.json"]),
  ).records;
test("人物圆环布局、自由拖动与节点创建仅改变位置，不影响角色顺序或其他资料", () => {
  const data = initial(),
    b = data.books[0],
    actors = [0, 1, 2, 3].map((i) => ({
      kind: "角色",
      title: "角色" + i,
      content: "",
      removed: false,
    }));
  b.cards.push(
    ...actors,
    { kind: "时间线", title: "事件", content: "", removed: false },
    { ...actors[1], removed: true },
  );
  assert.deepEqual(
    actorNodes(b.cards).map(({ x, y }) => ({ x, y })),
    [
      { x: 240, y: 40 },
      { x: 420, y: 220 },
      { x: 240, y: 400 },
      { x: 60, y: 220 },
    ],
  );
  assert.deepEqual(actorPosition(0, 10), { x: 400, y: 40 });
  assert.ok(b.cards.every((c) => c.canvasPosition === undefined));
  assert.equal(moveActor(b, actors[0], { x: -16.4, y: 21.8 }), true);
  assert.equal(moveActor(b, b.cards[4], { x: 1, y: 2 }), false);
  assert.equal(moveActor(b, actors[0], { x: Infinity, y: 1 }), false);
  assert.equal(moveActor(b, { ...actors[0] }, { x: 9, y: 11 }), false);
  assert.deepEqual(actors[0].canvasPosition, { x: -16, y: 22 });
  const added = addActor(b, { x: 10, y: 130 });
  assert.deepEqual(added.canvasPosition, { x: 10, y: 100 });
  assert.equal(added.title, "新角色");
  assert.equal(added.character.role, 0);
  assert.deepEqual(
    decode(JSON.stringify(data)).books[0].cards.map((c) => c.title),
    [...actors.map((c) => c.title), "事件", "角色1", "新角色"],
  );
  for (const invalid of [{ x: "12", y: 0 }, { x: 0.5, y: 0 }, null, { x: 0 }]) {
    actors[0].canvasPosition = invalid;
    assert.throws(() => decode(JSON.stringify(data)), /参考卡/);
  }
  delete actors[0].canvasPosition;
  b.cards[4].canvasPosition = { x: 1, y: 1 };
  assert.throws(() => decode(JSON.stringify(data)), /参考卡/);
});
test("适应画布、光标缩放、全屏切换、四向曲线及拖线命中", () => {
  const nodes = [
    { x: 160, y: 40 },
    { x: 40, y: 230 },
    { x: 280, y: 230 },
  ];
  const initial = initialActorFrame(nodes, 383, 654);
  assert.equal(Math.round(initial.scale * 100), 75);
  const old = project(initial, nodes[0]),
    resized = project(resizeActorFrame(initial, 1488, 804), nodes[0]);
  assert.ok(Math.hypot(old.x - resized.x, old.y - resized.y) < 1e-9);
  const f = actorFrame(nodes, 1488, 804, undefined, 1);
  assert.equal(f.scale, 1);
  assert.equal(actorFrame(nodes, 383, 654, undefined, 0.78).scale, 0.78);
  const p = { x: 355, y: 270 };
  for (const n of [-2, 0.8, 50]) {
    const zoom = { ...f, ...zoomAt(f, n, p) };
    assert.ok(zoom.scale >= 0.4 && zoom.scale <= 1.8);
    const pos = unproject(f, p),
      next = project(zoom, pos);
    assert.ok(Math.hypot(next.x - p.x, next.y - p.y) < 0.000001);
  }
  const o = { x: 12, y: 23 };
  for (const [port, x, y] of [
    ["left", -300, 50],
    ["top", 70, -230],
    ["right", 350, 11],
    ["bottom", 0, 300],
  ]) {
    const curve = actorCurve(o, { x, y }, 1),
      hit = actorPort(o, port, 1);
    assert.equal(nearCurve(curve, curve.mid), true);
    assert.ok(
      Math.abs(Math.hypot(curve.a.x - hit.x, curve.a.y - hit.y) - 6) < 0.01,
    );
    assert.equal(actorAt([o], hit, 1), o);
  }
  assert.equal(
    actorAt([o], { x: o.x + actorWidth / 2, y: o.y + actorHeight / 2 }, 1),
    o,
  );
  assert.equal(actorAt([o], { x: 100, y: 400 }, 1), undefined);
});
test("连线禁止同角色、异书和反向重复，拒绝过期修改与异常标签，更新经由资料索引可见", () => {
  const b = initial().books[0],
    a = addActor(b, { x: 100, y: 90 }),
    other = addActor(b, { x: 300, y: 90 });
  assert.throws(() => connectActors(b, a, a), /自己/);
  assert.throws(() => connectActors(b, a, { ...other }), /删除/);
  const edge = connectActors(b, a, other);
  const stamp = actorEdgeStamp(edge);
  assert.equal(edge.type, "other");
  assert.equal(edge.link.label, "");
  assert.throws(() => connectActors(b, other, a), /已有/);
  assert.throws(
    () => editActorEdge(b, edge, stamp, "enemy", "长".repeat(13)),
    /12/,
  );
  assert.throws(
    () => editActorEdge(b, edge, stamp, "other-name", "陌生"),
    /未知/,
  );
  editActorEdge(b, edge, stamp, "enemy", " 宿敌 ");
  assert.throws(() => editActorEdge(b, edge, stamp, "love", "改动"), /变更/);
  assert.throws(() => eraseActorEdge(b, edge, stamp), /变更/);
  const [rel] = read(b).characterRelations;
  assert.equal(rel.label, "宿敌");
  assert.equal(rel.relationType, "enemy");
  const [next] = actorEdges(b.cards);
  eraseActorEdge(b, next, actorEdgeStamp(next));
  assert.deepEqual(actorEdges(b.cards), []);
});
test("原版单书 JSON 按编号映射同名角色、双向关系与未识别扩展，拖动及重排后原位置不串卡", () => {
  const b = load(),
    [a, other] = b.cards;
  assert.deepEqual(a.canvasPosition, { x: -15, y: 50 });
  assert.deepEqual(other.canvasPosition, { x: 123, y: 560 });
  b.cards.reverse();
  moveActor(b, a, { x: 303, y: -41 });
  const next = addActor(b, { x: 175, y: 70 });
  const [edge] = actorEdges(b.cards);
  assert.equal(edge.from, a);
  assert.equal(edge.to, other);
  assert.equal(edge.type, "family");
  assert.equal(edge.reverse.label, "家人");
  editActorEdge(b, edge, actorEdgeStamp(edge), "friend", "青梅", "竹马");
  const before = JSON.stringify(b);
  const text = exportBookJson(b),
    r = JSON.parse(text).reference;
  assert.equal(JSON.stringify(b), before);
  const positions = r.characterCanvasPositions;
  assert.deepEqual(positions["121"], { x: 303, y: -41, extra: "保留" });
  assert.deepEqual(positions["122"], { x: 123, y: 560 });
  assert.deepEqual(positions["1"], { x: 25, y: 32 });
  assert.deepEqual(
    positions[r.characters.find((c) => c.name === next.title).id],
    next.canvasPosition,
  );
  assert.deepEqual(r.characterRelations, [
    {
      ...source().reference.characterRelations[0],
      relationType: "friend",
      label: "青梅",
      inkboatReverseLabel: "竹马",
    },
  ]);
  const again = parseBookJson(text).book;
  const [same] = actorEdges(again.cards);
  assert.equal(same.type, "friend");
  assert.equal(same.link.label, "青梅");
  assert.equal(same.reverse.label, "竹马");
  assert.deepEqual(same.from.canvasPosition, a.canvasPosition);
  eraseActorEdge(again, same, actorEdgeStamp(same));
  assert.deepEqual(
    JSON.parse(exportBookJson(again)).reference.characterRelations,
    [],
  );
});
test("整库 ZIP 迁入、修改、重导、跨批编号合并和角色回收恢复", () => {
  const zip = unpack(exportArchive(initial()));
  const ref = source().reference;
  for (const row of [...ref.characters, ...ref.characterRelations])
    row.bookId = "1";
  zip.files["idb/reference.json"] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-reference",
      store: "book-reference",
      records: [{ key: "1", value: { ...ref, version: 1, bookId: "1" } }],
    }),
  );
  const old = pack(zip),
    lib = importArchive(old, "batch").data;
  const b = lib.books[0],
    [a, other] = b.cards;
  moveActor(b, a, { x: -28, y: 401 });
  b.cards.reverse();
  const [edge] = actorEdges(b.cards);
  editActorEdge(b, edge, actorEdgeStamp(edge), "enemy", "敌对", "对头");
  a.removed = true;
  assert.deepEqual(actorEdges(b.cards), []);
  const changed = exportArchive(lib, old);
  assert.deepEqual(table(changed)[0].value.characterCanvasPositions["121"], {
    x: -28,
    y: 401,
    extra: "保留",
  });
  assert.equal(
    table(changed)[0].value.characterRelations[0].relationType,
    "enemy",
  );
  assert.equal(
    table(old)[0].value.characterRelations[0].relationType,
    "family",
  );
  const next = importArchive(changed, "next").data;
  next.books[0].cards.find((c) => c.removed).removed = false;
  const saved = exportArchive(next, changed),
    merged = combineArchives([saved, saved]);
  for (const copy of importArchive(merged, "both").data.books) {
    const [line] = actorEdges(copy.cards);
    assert.equal(line.type, "enemy");
    assert.equal(line.reverse.label, "对头");
    assert.equal(line.link.label, "敌对");
    assert.deepEqual(line.from.canvasPosition, a.canvasPosition);
    assert.deepEqual(line.to.canvasPosition, other.canvasPosition);
  }
});
test("旧版 inkboat 附加卡片仅按明确单书行号补回坐标，已有坐标与额外同名本地卡不受影响", () => {
  const data = JSON.parse(exportBookJson(load()));
  const [a, b] = data.inkboat.cards;
  delete a.canvasPosition;
  b.canvasPosition = { x: 300, y: 700 };
  data.inkboat.cards.push({
    kind: "角色",
    title: "阿青",
    content: "本机",
    removed: false,
  });
  const book = parseBookJson(JSON.stringify(data)).book;
  assert.deepEqual(
    book.cards.map((c) => c.canvasPosition),
    [{ x: -15, y: 50 }, { x: 300, y: 700 }, undefined],
  );
});
test("旧角色只含未完成坐标时使用圆环位置，另一个人的修改不污染原行", () => {
  const data = source();
  data.reference.characterCanvasPositions["121"] = { x: 33 };
  const b = parseBookJson(JSON.stringify(data)).book;
  assert.equal(b.cards[0].canvasPosition, undefined);
  assert.equal(actorNodes(b.cards)[0].x, actorPosition(0, 2).x);
  moveActor(b, b.cards[1], { x: -20, y: -90 });
  const r = JSON.parse(exportBookJson(b)).reference;
  assert.deepEqual(r.characterCanvasPositions["121"], { x: 33 });
  assert.deepEqual(r.characterCanvasPositions["122"], { x: -20, y: -90 });
});
