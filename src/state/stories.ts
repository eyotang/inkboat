import { signal, computed, cleanup, effect } from "nsh";
import type { Desktop } from "../persistence/ports";
import type { Camera, Point } from "../core/storyCanvas";
import { unproject, zoomAt } from "../core/storyCanvas";
import type { Services } from "./ports";
import { createStoryIdeas } from "./storyIdeas";
import type { Session } from "./session";
import type { createCards } from "./cards";
import type { Selection } from "./selection";
import { recycledChapters } from "../core/recycle";
import {
  lineTitle,
  matches,
  storyKey,
  storyId,
  newLine,
  insertStoryNode,
  linkStoryNodes,
  emptyStories,
  validateStories,
  arrangeStories,
  removeLine,
  removeNode,
  storyLayout,
  type Stories,
  type StoryId,
  type StoryNode,
  type StoryLine,
  type Binding,
  type NodeEdge,
  type LineEdge,
} from "../core/stories";

type Page = "思维导图" | "故事线" | "时间轴" | "绑定关系";
type Edit = {
  graph: Stories;
  base: string;
  key: "node" | "line";
  id: number;
  added: boolean;
};
type Anchor = { storyKey?: string; title: string };
type Source = { id: string; title: string; item: Anchor };
export function createStories(
  session: Session,
  cards: ReturnType<typeof createCards>,
  run: Services["runLocal"],
  model: () => string,
) {
  const { b, ready, failed, edit, repo, provenance } = session;
  const owner = signal<ReturnType<typeof b> | null>(null),
    page = signal<Page>("思维导图"),
    full = signal(false),
    onlyMain = signal(false);
  const windowId = signal(0);
  const detached = () => !!windowId();
  let generation = 0;
  let popup: ReturnType<Desktop["pane"]> | undefined;
  let away: (() => boolean) | undefined;
  let returnToRail: (() => void) | undefined;
  const active = computed<boolean>(
    () => owner() === b() && (detached() || cards.kind() === "大纲"),
  );
  const docked = computed<boolean>(() => active() && !detached());
  const graph = () => b().stories ?? emptyStories();
  const draft = signal<Edit | null>(null),
    msg = signal(""),
    confirm = signal(false);
  const editing = computed<boolean>(() => !!draft());
  const working = () => draft()?.graph ?? graph();
  const node = () =>
    draft()?.key === "node"
      ? working().storylineNodes.find((n) => n.id === draft()!.id)
      : undefined;
  const line = () =>
    draft()?.key === "line"
      ? working().storylines.find((n) => n.id === draft()!.id)
      : undefined;
  const size = signal({ width: 370, height: 320 });
  const camera = signal<Camera | undefined>(undefined);
  const notice = signal("");
  const resetView = () => camera.set(undefined);
  const view = computed(() => {
    const s = graph(),
      main = new Set(
        s.storylines
          .filter((l) => (l.lineType ?? "main") === "main")
          .map((l) => String(l.id)),
      );
    return storyLayout(
      s.storylineNodes.filter(
        (n) => !onlyMain() || main.has(String(n.storylineId)),
      ),
      0,
      size().width,
      size().height,
      camera(),
      full() || detached() ? 1 : 0.78,
      s.storylineNodeRelations,
    );
  });
  const pending = new Map<Anchor, string>();
  let serial = 0;
  function source(items: Anchor[]): Source[] {
    let reserved: Set<string> | undefined;
    return items.map((item) => {
      let id = storyKey(item);
      if (!id) {
        if (!pending.has(item)) {
          reserved ??= new Set(
            [...b().cards, ...b().chapters, ...recycledChapters(b())].map(
              storyKey,
            ),
          );
          while (reserved.has("local:" + serial)) serial++;
          pending.set(item, "local:" + serial++);
        }
        id = pending.get(item)!;
      }
      return { id, title: item.title || "未命名", item };
    });
  }
  const chapters = () => source(b().chapters);
  const refs = (kind: "角色" | "设定" | "时间线") =>
    source(
      b().cards.filter(
        (c) => c.kind === kind && !c.removed && provenance.allowed(b(), c),
      ),
    );
  const chapterName = (id?: StoryId | null) =>
    b().chapters.find((c) => matches(storyKey(c), id))?.title;
  function cancel() {
    draft.set(null);
    pending.clear();
    confirm.set(false);
    msg.set("");
  }
  function releaseWindow() {
    // Invalidate old close callbacks before handing control back to the host.
    const handle = popup;
    popup = undefined;
    away = undefined;
    windowId.set(0);
    handle?.close();
  }
  function popout(
    open: (
      render: () => unknown,
      closed: () => void,
    ) => ReturnType<Desktop["pane"]>,
    shelf: () => boolean,
    draw: (id: number) => unknown,
  ) {
    if (!docked() || shelf() || editing()) return false;
    const id = ++generation;
    try {
      popup = open(
        () => draw(id),
        () => {
          if (windowId() !== id) return;
          popup = undefined;
          close();
        },
      );
      away = shelf;
      full.set(false);
      windowId.set(id);
      return true;
    } catch {
      notice.set("当前宿主无法打开独立窗口");
      return false;
    }
  }
  function dock() {
    if (!detached() || !active() || away?.()) return;
    full.set(false);
    popup?.activateMain?.();
    if (returnToRail) cards.kind.set("大纲");
    else cards.show("大纲");
    releaseWindow();
    returnToRail?.();
  }
  effect(() => {
    if (detached() && owner() && (owner() !== b() || away?.())) close();
  });
  cleanup(releaseWindow);
  function close() {
    returnToRail = undefined;
    cancel();
    owner.set(null);
    full.set(false);
    resetView();
    notice.set("");
    ideas.reset();
    onlyMain.set(false);
    page.set("思维导图");
    releaseWindow();
  }
  function show() {
    if (detached() && active() && !away?.()) return dock();
    close();
    cards.show("大纲");
    owner.set(b());
  }
  function openRail(restore: () => void) {
    if (detached() && active() && !away?.()) {
      returnToRail = restore;
      return dock();
    }
    close();
    returnToRail = restore;
    cards.kind.set("大纲");
    owner.set(b());
  }
  function start(
    key: "node" | "line",
    id?: number,
    parent?: number,
    kind: "branch" | "peer" | "link" = "branch",
    position?: Point,
  ) {
    if (!active() || !ready() || failed()) return;
    notice.set("");
    cancel();
    const stage: Stories = JSON.parse(JSON.stringify(graph()));
    if (id === undefined) {
      if (key === "line") {
        const item = newLine(stage, "");
        stage.storylines.push(item);
        id = item.id;
      } else {
        if (parent !== undefined && !view().positions.has(String(parent)))
          return;
        id = insertStoryNode(stage, parent, kind, position).id;
      }
    }
    draft.set({
      graph: stage,
      base: JSON.stringify(graph()),
      key,
      id,
      added: !graph()[key === "line" ? "storylines" : "storylineNodes"].some(
        (n) => n.id === id,
      ),
    });
  }
  function changed() {
    if (!draft()) return;
    draft.set({ ...draft()! });
    msg.set("");
    confirm.set(false);
  }
  function update(fields: Partial<StoryNode & StoryLine>) {
    const target = node() ?? line();
    if (!target) return;
    Object.assign(target, fields);
    changed();
  }
  function commit(s: Stories) {
    if (!active() || !ready() || failed()) return false;
    if (draft() && draft()!.base !== JSON.stringify(graph())) {
      msg.set("故事线或时间线绑定已在其他窗口修改，请重开表单");
      return false;
    }
    try {
      validateStories(s);
    } catch {
      msg.set("请核对连线和所属故事线");
      return false;
    }
    const keys = new Set<string>();
    for (const n of s.storylineNodes)
      for (const id of [
        ...(n.chapterIds ?? []),
        ...(n.characterIds ?? []),
        ...(n.settingIds ?? []),
      ])
        keys.add(String(id));
    for (const l of s.storylines)
      for (const id of [
        l.firstChapterId,
        l.revealChapterId,
        ...(l.keyCharacterIds ?? []),
      ])
        keys.add(String(id));
    for (const b of s.plotBindings)
      for (const id of [b.chapterId, b.timelineEventId]) keys.add(String(id));
    for (const e of s.timelineLinks) keys.add(String(e.eventId));
    edit(() => {
      for (const [item, id] of pending) if (keys.has(id)) item.storyKey = id;
      b().stories = s;
    });
    cancel();
    return true;
  }
  function save(status?: string) {
    const item = node() ?? line(),
      s = draft()?.graph;
    if (!s || !item) return;
    const title = (node()?.title ?? lineTitle(line())).trim();
    if (!title) return msg.set(node() ? "请填写节点名称" : "请填写故事线名称");
    if (node() && !node()!.storylineId) return msg.set("请选择所属故事线");
    const current = node();
    if (
      current &&
      !s.storylines.some(
        (l) => matches(l.id, current.storylineId) && l.lineType === "main",
      )
    )
      onlyMain.set(false);
    if (current?.tags) current.tags = current.tags.filter(Boolean);
    item.title = title;
    item.updateTime = new Date().toISOString();
    if (status) item.status = status;
    const fresh = draft()?.added;
    if (commit(s) && fresh) resetView();
  }
  function remove() {
    const current = draft();
    if (!current || current.added) return;
    if (
      line() &&
      current.graph.storylineNodes.some((n) =>
        matches(n.storylineId, current.id),
      )
    )
      return msg.set("请先移出或删除该故事线的节点");
    if (!confirm()) return confirm.set(true);
    // Discard unrelated pending form edits before deleting.
    const graph: Stories = JSON.parse(JSON.stringify(b().stories));
    if (current.key === "node") removeNode(graph, current.id);
    else removeLine(graph, current.id);
    commit(graph);
  }
  function connect(id: string, relationType: string, description: string) {
    const s = working(),
      n = node(),
      l = line();
    const relation = {
      id: storyId(s),
      strength: 3,
      relationType,
      description: description.trim(),
    };
    if (n && s.storylineNodes.some((o) => o.id !== n.id && matches(o.id, id))) {
      if (
        s.storylineNodeRelations.some(
          (e) =>
            matches(e.fromNodeId, n.id) &&
            matches(e.toNodeId, id) &&
            e.relationType === relationType,
        )
      )
        return msg.set("这条连线已存在");
      s.storylineNodeRelations.push({
        ...relation,
        fromNodeId: String(n.id),
        toNodeId: id,
      });
    } else if (
      l &&
      s.storylines.some((o) => o.id !== l.id && matches(o.id, id))
    ) {
      if (
        s.storylineRelations.some(
          (e) =>
            matches(e.fromStorylineId, l.id) &&
            matches(e.toStorylineId, id) &&
            e.relationType === relationType,
        )
      )
        return msg.set("这条连线已存在");
      s.storylineRelations.push({
        ...relation,
        fromStorylineId: String(l.id),
        toStorylineId: id,
      });
    } else return msg.set("请选择关联目标");
    changed();
  }
  function disconnect(edge: NodeEdge | LineEdge) {
    if (!draft()) return;
    const s = working();
    if ("fromNodeId" in edge)
      s.storylineNodeRelations = s.storylineNodeRelations.filter(
        (e) => e !== edge,
      );
    else s.storylineRelations = s.storylineRelations.filter((e) => e !== edge);
    changed();
  }
  function bind(range: ReturnType<Selection["current"]>, eventId: string) {
    const n = node(),
      s = working();
    if (!n) return;
    const c = range && chapters().find((t) => t.item === range.chapter);
    if (!c && !eventId) return msg.set("请先选中正文或选择时间节点");
    if (
      s.plotBindings.some(
        (b) =>
          matches(b.storylineNodeId, n.id) &&
          String(b.timelineEventId ?? "") === eventId &&
          String(b.chapterId ?? "") === (c?.id ?? "") &&
          b.anchorStart === (range?.start ?? null) &&
          b.anchorEnd === (range?.end ?? null),
      )
    )
      return msg.set("这条绑定已存在");
    const time = new Date().toISOString();
    s.plotBindings.push({
      id: storyId(s),
      userId: "guest",
      storylineNodeId: String(n.id),
      timelineEventId: eventId || null,
      chapterId: c?.id ?? null,
      anchorText: range ? range.body.slice(range.start, range.end) : "",
      anchorStart: range?.start ?? null,
      anchorEnd: range?.end ?? null,
      anchorLabel: "",
      note: "",
      createTime: time,
      updateTime: time,
      payload: null,
    });
    if (c && !n.chapterIds?.some((id) => matches(id, c.id)))
      n.chapterIds = [...(n.chapterIds ?? []), c.id];
    changed();
  }
  function unbind(binding: Binding) {
    const s = working();
    if (!active() || !s.plotBindings.includes(binding)) return;
    const remaining = s.plotBindings.filter((e) => e !== binding);
    if (!draft()) {
      commit({ ...s, plotBindings: remaining });
      return;
    }
    s.plotBindings = remaining;
    changed();
  }
  function writable() {
    return active() && ready() && !failed() && !editing();
  }
  function arrange() {
    if (!writable() || !graph().storylineNodes.length) return;
    edit(() => arrangeStories(graph()));
    resetView();
    notice.set("导图已整理");
  }
  function link(from: number, to: number) {
    if (!writable()) return;
    if (![from, to].every((id) => view().positions.has(String(id))))
      return notice.set("请在当前导图中选择节点");
    const s = graph();
    const next = {
      ...s,
      storylineNodeRelations: [...s.storylineNodeRelations],
    };
    try {
      linkStoryNodes(next, from, to);
      if (commit(next)) notice.set("连线已保存");
    } catch (e) {
      notice.set(e instanceof Error ? e.message : "保存连线失败");
    }
  }
  function cut(edge: NodeEdge) {
    const s = graph();
    if (!writable() || !s.storylineNodeRelations.includes(edge)) return;
    if (
      commit({
        ...s,
        storylineNodeRelations: s.storylineNodeRelations.filter(
          (e) => e !== edge,
        ),
      })
    )
      notice.set("连线已删除");
  }
  const token = (id: number, side = "move") =>
    ["story", repo.current(), b().localBookId, id, side].join("/");
  function move(id: number, point: Point) {
    if (!writable()) return;
    const item = view().positions.get(String(id))?.n;
    if (!item) return;
    const v = view().viewport,
      p = unproject(v, point);
    camera.set(v);
    edit(() => {
      item.positionX = Math.round(p.x - 90);
      item.positionY = Math.round(p.y - 65);
      item.updateTime = new Date().toISOString();
    });
    notice.set("");
  }
  function zoom(scale: number, point?: Point) {
    camera.set(zoomAt(view().viewport, scale, point));
  }
  const ideas = createStoryIdeas(session, active, run, model, (item) => {
    if (!writable()) return false;
    const next: Stories = JSON.parse(JSON.stringify(graph()));
    const line = {
      ...newLine(next, item.title),
      lineType: item.lineType,
      summary: item.summary,
      importance: item.lineType === "main" ? 5 : 3,
    };
    next.storylines.push(line);
    const n = insertStoryNode(next);
    Object.assign(n, {
      title: item.title,
      summary: item.summary,
      storylineId: String(line.id),
    });
    if (!commit(next)) return false;
    if (item.lineType !== "main") onlyMain.set(false);
    resetView();
    notice.set("AI 建议已采纳");
    return true;
  });
  return {
    active: docked,
    windowId,
    detached,
    focusMain: () => popup?.activateMain?.(),
    dock,
    popout,
    editing,
    show,
    openRail,
    close,
    full,
    page,
    onlyMain,
    graph,
    working,
    size,
    camera,
    notice,
    resetView,
    link,
    cut,
    ideas,
    zoom,
    view,
    token,
    move,
    arrange,
    refs,
    chapters,
    chapterName,
    draft,
    node,
    line,
    start,
    save,
    cancel,
    update,
    changed,
    remove,
    connect,
    disconnect,
    bind,
    unbind,
    msg,
    confirm,
  };
}
export type StoryState = ReturnType<typeof createStories>;
