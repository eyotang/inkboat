import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  arrangeStories,
  emptyStories,
  insertStoryNode,
  linkStoryNodes,
  storyLayout,
} from "../src/core/stories.ts";
import {
  nearCurve,
  nodeAt,
  portAt,
  project,
  unproject,
  storyFrame,
  storyCurve,
  zoomAt,
} from "../src/core/storyCanvas.ts";
import { parseStoryIdeas, storyPrompt } from "../src/core/storyIdeas.ts";
import { exportBookJson, parseBookJson } from "../src/exchange/bookTransfer.ts";

const close = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-8);
test("负坐标可居中，指针缩放、平移及小地图投影保持世界坐标，缩放限 40%—180%", () => {
  const nodes = [
    { positionX: -220, positionY: -150 },
    { positionX: 350, positionY: 0 },
  ];
  const { viewport, miniature } = storyFrame(nodes, 640, 440);
  const pos = { x: -90, y: -70 };
  const mouse = project(viewport, pos);
  close(unproject(viewport, mouse), pos);
  close(unproject(miniature, project(miniature, pos)), pos);
  for (const [scale, expected] of [
    [0.1, 0.4],
    [1, 1],
    [2, 1.8],
  ]) {
    const next = { ...viewport, ...zoomAt(viewport, scale, mouse) };
    assert.equal(next.scale, expected);
    close(project(next, pos), mouse);
  }
  const resized = storyFrame(nodes, 1200, 740, viewport).viewport;
  assert.equal(resized.width, 1200);
  assert.equal(resized.height, 740);
});
test("边随卡片方向切换端口，双向边分开，过滤后的端点不会残留", () => {
  const from = { x: 0, y: 0 },
    to = { x: 280, y: 50 };
  const c = storyCurve(from, to, 1);
  assert.deepEqual(c.a, portAt(from, "right", 1));
  assert.deepEqual(c.b, portAt(to, "left", 1));
  assert.ok(nearCurve(c, c.mid));
  assert.equal(nearCurve(c, from), false);
  assert.deepEqual(
    storyCurve(to, { x: 280, y: -220 }, 1).a,
    portAt(to, "top", 1),
  );
  assert.equal(nodeAt([from, to], c.b, 1), to);
  assert.equal(nodeAt([from, to], c.mid, 1), undefined);
  const s = emptyStories(),
    a = insertStoryNode(s),
    b = insertStoryNode(s);
  linkStoryNodes(s, a.id, b.id);
  linkStoryNodes(s, b.id, a.id);
  assert.throws(() => linkStoryNodes(s, a.id, b.id, "branch"), /同向/);
  assert.throws(() => linkStoryNodes(s, a.id, a.id));
  assert.throws(() => linkStoryNodes(s, 99, a.id));
  const layout = (nodes) =>
    storyLayout(nodes, 1, 720, 440, undefined, 1, s.storylineNodeRelations);
  const { paths } = layout(s.storylineNodes);
  assert.notDeepEqual(paths[0].curve.mid, paths[1].curve.mid);
  assert.equal(layout([a]).paths.length, 0);
});
test("自动整理以叶节点居中分支，同时保留独立环与深链", () => {
  const graph = emptyStories();
  graph.storylineNodes = Array.from({ length: 15000 }, (_, id) => ({ id }));
  const connect = (fromNodeId, toNodeId) =>
    graph.storylineNodeRelations.push({ fromNodeId, toNodeId });
  connect(0, 1);
  connect(0, 2);
  connect(1, 3);
  connect(1, 4);
  connect(5, 6);
  connect(6, 5);
  for (let i = 7; i < 14999; i++) connect(i, i + 1);
  arrangeStories(graph);
  const result = graph.storylineNodes.map((n) => [n.positionX, n.positionY]);
  assert.deepEqual(result.slice(0, 5), [
    [80, 280],
    [350, 160],
    [350, 400],
    [620, 80],
    [620, 240],
  ]);
  assert.equal(new Set(result.map(String)).size, 15000);
});
test("空白落点、分支和同级遵循原版方向，单书导出重载保留坐标、连线及未知字段", () => {
  const data = initial(),
    owner = data.books[0],
    s = emptyStories();
  owner.stories = s;
  const a = insertStoryNode(s);
  a.title = "开端";
  const b = insertStoryNode(s, a.id, "branch");
  b.title = "转折";
  const c = insertStoryNode(s, b.id, "peer");
  c.title = "暗线";
  const d = insertStoryNode(s, c.id, "link", { x: -50, y: 155 });
  d.title = "呼应";
  assert.equal(d.positionX, -140);
  assert.equal(d.positionY, 90);
  s.storylineNodeRelations[0].payload = { preserved: true };
  assert.deepEqual(
    s.storylineNodeRelations.map((e) => [
      e.fromNodeId,
      e.toNodeId,
      e.relationType,
    ]),
    [
      [String(a.id), String(b.id), "branch"],
      [String(a.id), String(c.id), "branch"],
      [String(c.id), String(d.id), "link"],
    ],
  );
  assert.doesNotThrow(() => decode(JSON.stringify(data)));
  const imported = parseBookJson(exportBookJson(owner)).book.stories;
  assert.equal(imported.storylineNodeRelations[0].payload.preserved, true);
  assert.equal(imported.storylineNodes[3].positionX, -140);
  assert.equal(imported.storylineNodeRelations[2].relationType, "link");
});
test("生成建议沿用剧情分析提示词，按 40 章和 30 角色截取，忽略未批准的输出字段并限制为五条", () => {
  const text = storyPrompt(
    { "structured-analysis.storylineSuggest": { text: "仅返回故事候选" } },
    Array.from({ length: 45 }, (_, i) => "章" + i),
    Array.from({ length: 34 }, (_, i) => "角色" + i),
    ["清晨 归航"],
  );
  assert.match(text, /仅返回故事候选/);
  assert.match(text, /章39/);
  assert.match(text, /角色29/);
  assert.doesNotMatch(text, /章40|角色30/);
  const rows = parseStoryIdeas(
    JSON.stringify({
      storylines: [
        {
          title: "灯塔",
          goal: "归途",
          lineType: "branch",
          id: 5,
          accepted: true,
          payload: "不应进入",
        },
        { title: "灯塔", summary: "重复" },
        null,
        ...Array.from({ length: 8 }, (_, i) => ({
          title: "支线" + i,
          lineType: "未知",
        })),
      ],
    }),
  );
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], {
    title: "灯塔",
    summary: "归途",
    lineType: "branch",
  });
  assert.equal(rows[1].lineType, "main");
  assert.throws(() => parseStoryIdeas('{"storylines":[{"summary":"缺标题"}]}'));
  assert.throws(() => parseStoryIdeas('{"storylines":['));
});
