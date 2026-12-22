import { project, storyCurve, storyFrame, type Camera } from "./storyCanvas.ts";
// Keep the native rows, including opaque payloads. Only mutate fields the reader edited.
export type StoryId = string | number;
type Entity = {
  id: number;
  bookId?: StoryId;
  userId?: string;
  updateTime?: string;
  createTime?: string;
  payload?: unknown;
};
export type StoryLine = Entity & {
  title?: string;
  name?: string;
  lineType?: string;
  status?: string;
  importance?: number;
  summary?: string;
  goal?: string;
  conflict?: string;
  chapterRangeText?: string;
  firstChapterId?: StoryId | null;
  revealChapterId?: StoryId | null;
  keyCharacterIds?: StoryId[];
  hookCount?: number;
  pendingHookCount?: number;
};
export type StoryNode = Entity & {
  title: string;
  storylineId?: StoryId;
  nodeType?: string;
  status?: string;
  summary?: string;
  location?: string;
  tags?: string[];
  chapterIds?: StoryId[];
  characterIds?: StoryId[];
  settingIds?: StoryId[];
  predecessorNodeIds?: StoryId[];
  successorNodeIds?: StoryId[];
  positionX?: number;
  positionY?: number;
  sortNo?: number;
};
type Relation = Partial<Entity> & {
  relationType?: string;
  description?: string;
  strength?: number;
};
export type LineEdge = Relation & {
  fromStorylineId: StoryId;
  toStorylineId: StoryId;
};
export type NodeEdge = Relation & { fromNodeId: StoryId; toNodeId: StoryId };
export type Binding = Entity & {
  storylineNodeId?: StoryId | null;
  timelineEventId?: StoryId | null;
  chapterId?: StoryId | null;
  anchorText?: string;
  anchorLabel?: string;
  note?: string;
  anchorStart?: number | null;
  anchorEnd?: number | null;
};
export type Stories = {
  storylines: StoryLine[];
  storylineNodes: StoryNode[];
  storylineRelations: LineEdge[];
  storylineNodeRelations: NodeEdge[];
  plotBindings: Binding[];
  timelineLinks: { eventId: StoryId; storylineId: StoryId }[];
};
export const lineTypes = {
  main: "主线",
  branch: "支线",
  character: "人物线",
  emotion: "感情线",
  foreshadow: "伏笔线",
};
export const nodeTypes = {
  plot: "情节点",
  character: "人物节点",
  clue: "线索节点",
  location: "地点节点",
  organization: "组织节点",
  goal: "目标节点",
  ability: "能力节点",
  turning: "转折节点",
  custom: "自定义",
};
export const nodeRelations = {
  branch: "分支",
  peer: "同级",
  link: "关联",
  cause: "因果",
  influence: "影响",
  foreshadow: "伏笔",
  conflict: "冲突",
};
export const lineRelations = {
  drive: "推动",
  dependency: "依赖",
  influence: "影响",
  foreshadow: "伏笔",
  conflict: "冲突",
};
export const emptyStories = (): Stories => ({
  storylines: [],
  storylineNodes: [],
  storylineRelations: [],
  storylineNodeRelations: [],
  plotBindings: [],
  timelineLinks: [],
});
export const lineTitle = (line?: StoryLine) =>
  line?.title ?? line?.name ?? "未命名故事线";
export const matches = (a: unknown, b: unknown) =>
  a != null && b != null && String(a) === String(b);

// An imported target already has a stable key. Locally created targets receive a
// separate token only when linked. Neither chapter order nor titles are identities.
type Target = {
  storyKey?: string;
  referenceId?: number;
  singleBookRow?: number;
  legacy?: { chapter?: { id?: StoryId } };
};
export function storyKey(target: Target) {
  return String(
    target.referenceId ??
      target.singleBookRow ??
      target.legacy?.chapter?.id ??
      target.storyKey ??
      "",
  );
}
const isId = (x: unknown): x is StoryId =>
  Number.isSafeInteger(x) || (typeof x === "string" && !!x.trim());
function requireValid(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error("故事线" + why);
}
export function validateStories(s: Stories, owner?: string, local = false) {
  requireValid(s && typeof s === "object", "数据异常");
  const rows = (list: Partial<Entity>[], optional = false) => {
    requireValid(Array.isArray(list), "数据结构异常");
    const ids = new Set<string>();
    for (const row of list) {
      requireValid(
        row && typeof row === "object" && !Array.isArray(row),
        "记录异常",
      );
      if (
        owner !== undefined &&
        ((!optional && !local) || row.bookId !== undefined)
      )
        requireValid(
          isId(row.bookId) && String(row.bookId) === owner,
          "归属与作品不符",
        );
      if (optional && row.id === undefined) continue;
      requireValid(
        Number.isSafeInteger(row.id) && !ids.has(String(row.id)),
        "编号重复或无效",
      );
      ids.add(String(row.id));
    }
    return ids;
  };
  const lines = rows(s.storylines),
    nodes = rows(s.storylineNodes);
  rows(s.storylineRelations, true);
  rows(s.storylineNodeRelations, true);
  rows(s.plotBindings);
  const strings = (...values: unknown[]) =>
    requireValid(
      values.every((v) => v == null || typeof v === "string"),
      "文字异常",
    );
  const numbers = (...values: unknown[]) =>
    requireValid(
      values.every((v) => v == null || Number.isFinite(v)),
      "坐标或数值异常",
    );
  const ids = (...values: unknown[]) =>
    requireValid(
      values.every(
        (v) => v === undefined || (Array.isArray(v) && v.every(isId)),
      ),
      "关联列表异常",
    );
  const has = (set: Set<string>, v: unknown) => isId(v) && set.has(String(v));
  for (const line of s.storylines) {
    strings(
      line.title,
      line.name,
      line.lineType,
      line.status,
      line.summary,
      line.goal,
      line.conflict,
      line.chapterRangeText,
    );
    requireValid(typeof (line.title ?? line.name) === "string", "标题异常");
    numbers(line.importance);
    ids(line.keyCharacterIds);
    for (const v of [line.firstChapterId, line.revealChapterId])
      requireValid(v == null || isId(v), "章节编号异常");
  }
  for (const n of s.storylineNodes) {
    requireValid(
      typeof n.title === "string" &&
        (n.storylineId == null ||
          n.storylineId === "" ||
          has(lines, n.storylineId)),
      "节点标题或所属故事线异常",
    );
    strings(n.nodeType, n.status, n.summary, n.location);
    numbers(n.positionX, n.positionY, n.sortNo);
    ids(
      n.chapterIds,
      n.characterIds,
      n.settingIds,
      n.predecessorNodeIds,
      n.successorNodeIds,
    );
    requireValid(
      n.tags === undefined ||
        (Array.isArray(n.tags) && n.tags.every((t) => typeof t === "string")),
      "标签异常",
    );
    for (const id of [
      ...(n.predecessorNodeIds ?? []),
      ...(n.successorNodeIds ?? []),
    ])
      requireValid(has(nodes, id) && !matches(id, n.id), "前后置节点不存在");
  }
  const edge = (e: Relation, a: unknown, b: unknown, set: Set<string>) => {
    strings(e.relationType, e.description);
    numbers(e.strength);
    requireValid(has(set, a) && has(set, b) && !matches(a, b), "连线端点异常");
  };
  for (const e of s.storylineRelations)
    edge(e, e.fromStorylineId, e.toStorylineId, lines);
  for (const e of s.storylineNodeRelations)
    edge(e, e.fromNodeId, e.toNodeId, nodes);
  for (const b of s.plotBindings) {
    strings(b.anchorText, b.anchorLabel, b.note);
    numbers(b.anchorStart, b.anchorEnd);
    requireValid(
      (b.storylineNodeId == null || has(nodes, b.storylineNodeId)) &&
        (b.chapterId == null || isId(b.chapterId)) &&
        (b.timelineEventId == null || isId(b.timelineEventId)),
      "正文锚点异常",
    );
  }
  requireValid(
    Array.isArray(s.timelineLinks) &&
      s.timelineLinks.every(
        (l) => l && isId(l.eventId) && has(lines, l.storylineId),
      ),
    "时间节点关联异常",
  );
}

export function storyId(s: Stories) {
  const ids = new Set<number>();
  for (const rows of [
    s.storylines,
    s.storylineNodes,
    s.storylineRelations,
    s.storylineNodeRelations,
    s.plotBindings,
  ])
    for (const row of rows) if (row.id != null) ids.add(row.id);
  let id = -1;
  while (ids.has(id)) id--;
  return id;
}
const created = (s: Stories) => {
  const now = new Date().toISOString();
  return {
    id: storyId(s),
    userId: "guest",
    createTime: now,
    updateTime: now,
    payload: null,
  };
};
export function newLine(s: Stories, title: string): StoryLine {
  return {
    ...created(s),
    title,
    lineType: "main",
    status: "active",
    importance: 3,
    summary: "",
    goal: "",
    conflict: "",
    chapterRangeText: "",
    firstChapterId: null,
    revealChapterId: null,
    keyCharacterIds: [],
    hookCount: 0,
    pendingHookCount: 0,
  };
}
export function newNode(s: Stories, line: StoryId): StoryNode {
  const n = s.storylineNodes.length;
  return {
    ...created(s),
    title: "",
    storylineId: String(line),
    nodeType: "plot",
    status: "active",
    summary: "",
    location: "",
    tags: [],
    chapterIds: [],
    characterIds: [],
    settingIds: [],
    predecessorNodeIds: [],
    successorNodeIds: [],
    positionX: 80 + (n % 3) * 240,
    positionY: 80 + Math.floor(n / 3) * 182,
    sortNo: (n + 1) * 10,
  };
}
export function removeNode(s: Stories, id: number) {
  s.storylineNodes = s.storylineNodes.filter((n) => n.id !== id);
  for (const n of s.storylineNodes)
    for (const key of ["predecessorNodeIds", "successorNodeIds"] as const)
      if (n[key]?.some((x) => matches(x, id)))
        n[key] = n[key]!.filter((x) => !matches(x, id));
  s.storylineNodeRelations = s.storylineNodeRelations.filter(
    (e) => !matches(e.fromNodeId, id) && !matches(e.toNodeId, id),
  );
  s.plotBindings = s.plotBindings.filter(
    (b) => !matches(b.storylineNodeId, id),
  );
}
export function removeLine(s: Stories, id: number) {
  if (s.storylineNodes.some((n) => matches(n.storylineId, id))) return false;
  s.storylines = s.storylines.filter((l) => l.id !== id);
  s.storylineRelations = s.storylineRelations.filter(
    (e) => !matches(e.fromStorylineId, id) && !matches(e.toStorylineId, id),
  );
  s.timelineLinks = s.timelineLinks.filter((l) => !matches(l.storylineId, id));
  return true;
}

// Centre parents on their children as in the original editor. Use an explicit
// postorder stack so a deep or cyclic imported graph cannot exhaust the call stack.
export function arrangeStories(s: Stories) {
  const children = new Map<string, string[]>(),
    targets = new Set<string>();
  for (const edge of s.storylineNodeRelations) {
    const a = String(edge.fromNodeId),
      b = String(edge.toNodeId);
    if (!children.has(a)) children.set(a, []);
    children.get(a)!.push(b);
    targets.add(b);
  }
  const seen = new Set<string>(),
    y = new Map<string, number>(),
    nextY: number[] = [],
    time = new Date().toISOString(),
    byId = new Map(s.storylineNodes.map((n) => [String(n.id), n]));
  let leaf = 80;
  function place(root: string) {
    if (seen.has(root)) return;
    const stack: [string, number, boolean][] = [[root, 0, false]];
    while (stack.length) {
      const [id, depth, finish] = stack.pop()!,
        node = byId.get(id);
      if (!node) continue;
      const branch = children.get(id) ?? [];
      if (!finish) {
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push([id, depth, true]);
        for (let i = branch.length - 1; i >= 0; i--)
          stack.push([branch[i], depth + 1, false]);
        continue;
      }
      let sum = 0,
        count = 0;
      for (const child of branch) {
        const row = y.get(child);
        if (row === undefined) continue;
        sum += row;
        count++;
      }
      const row = Math.max(nextY[depth] ?? 80, count ? sum / count : leaf);
      y.set(id, row);
      nextY[depth] = row + 160;
      if (!count) leaf = row + 160;
      node.positionX = 80 + depth * 270;
      node.positionY = Math.round(row);
      node.updateTime = time;
    }
  }
  for (const id of byId.keys()) if (!targets.has(id)) place(id);
  for (const id of byId.keys()) place(id);
}
export function storyLayout(
  nodes: StoryNode[],
  zoom: number,
  width: number,
  height = 360,
  camera?: Camera,
  max = 1,
  edges: NodeEdge[] = [],
) {
  const { viewport, miniature } = storyFrame(nodes, width, height, camera, max);
  if (zoom) viewport.scale = zoom;
  const { scale } = viewport;
  const cards = nodes.map((n) => ({
    n,
    ...project(viewport, { x: n.positionX ?? 0, y: n.positionY ?? 0 }),
  }));
  const positions = new Map(cards.map((c) => [String(c.n.id), c]));
  const groups = new Map<string, NodeEdge[]>();
  for (const edge of edges) {
    const key = [String(edge.fromNodeId), String(edge.toNodeId)]
      .sort()
      .join("/");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(edge);
  }
  const paths = [...groups.values()].flatMap((group) =>
    group.flatMap((edge, i) => {
      const a = positions.get(String(edge.fromNodeId)),
        b = positions.get(String(edge.toNodeId));
      if (!a || !b || a === b) return [];
      const curve = storyCurve(a, b, scale, (i - (group.length - 1) / 2) * 31);
      return [{ a, b, curve, edge }];
    }),
  );
  return { viewport, miniature, scale, cards, positions, paths };
}
export function linkStoryNodes(
  s: Stories,
  from: number,
  to: number,
  relationType = "link",
) {
  if (
    from === to ||
    ![from, to].every((id) => s.storylineNodes.some((n) => n.id === id))
  )
    throw Error("请选择不同的节点");
  if (
    s.storylineNodeRelations.some(
      (e) => matches(e.fromNodeId, from) && matches(e.toNodeId, to),
    )
  )
    throw Error("这两个节点已有同向连线");
  s.storylineNodeRelations.push({
    ...created(s),
    fromNodeId: String(from),
    toNodeId: String(to),
    relationType,
    strength: 3,
  });
}
export function insertStoryNode(
  s: Stories,
  source?: number,
  kind: "branch" | "peer" | "link" = "branch",
  pos?: { x: number; y: number },
) {
  if (!s.storylines.length)
    s.storylines.push({
      ...newLine(s, "主线"),
      importance: 5,
      summary: "作品核心故事线",
    });
  const from = s.storylineNodes.find((n) => n.id === source);
  if (source !== undefined && !from) throw Error("原节点已移除");
  const item = newNode(s, from?.storylineId ?? s.storylines[0].id);
  let parent = from?.id;
  if (from) {
    const peer = kind === "peer";
    if (peer) {
      const incoming = s.storylineNodeRelations.find((e) =>
        matches(e.toNodeId, from.id),
      );
      if (incoming) {
        parent = Number(incoming.fromNodeId);
        kind = "branch";
      }
    }
    item.positionX = (from.positionX ?? 0) + (peer ? 0 : 270);
    item.positionY = (from.positionY ?? 0) + (peer ? 160 : 0);
  }
  if (pos) {
    item.positionX = Math.round(pos.x - 90);
    item.positionY = Math.round(pos.y - 65);
  } else {
    while (
      s.storylineNodes.some(
        (n) =>
          Math.abs((n.positionX ?? 0) - item.positionX!) < 190 &&
          Math.abs((n.positionY ?? 0) - item.positionY!) < 140,
      )
    )
      item.positionY = item.positionY! + 160;
  }
  s.storylineNodes.push(item);
  if (parent !== undefined) linkStoryNodes(s, parent, item.id, kind);
  return item;
}
