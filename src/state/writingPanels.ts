import {
  signal,
  computed,
  linkedSignal,
  effect,
  cleanup,
  untracked,
} from "nsh";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { StoryState } from "./stories";
import {
  isReferenceTool,
  panelWidth,
  type WritingTool,
  type ReferenceTool,
} from "../core/writingPanels";

export function createWritingPanels(
  disk: Desktop,
  session: Session,
  nav: Navigation,
  stories: StoryState,
  flush: () => boolean,
  reviewing: () => boolean,
) {
  const { b, edit, data, ready } = session;
  const prefs = () => data().preferences;
  const selected = () => prefs().rightPanel;
  const active = () =>
    !nav.shelf() && !nav.panel() && !nav.section() && !nav.richVisible()
      ? selected()
      : "";
  const dragging = signal<number | null>(null);
  // An expanded chat borrows space from the editor only while it is open.
  const chatOwner = computed(() => (active() === "妙笔" ? b() : null));
  const expandedChat = linkedSignal(() => {
    chatOwner();
    return false;
  });
  const width = () =>
    dragging() ??
    (active() === "妙笔" && expandedChat()
      ? Math.min(600, prefs().rightPanelWidth + 160)
      : prefs().rightPanelWidth);
  const warning = signal("");
  const panes = new Map<
    ReferenceTool,
    {
      token: number;
      owner: ReturnType<typeof b>;
      handle: ReturnType<Desktop["pane"]>;
    }
  >();
  const tokens = signal<Record<string, number>>({});
  let sequence = 0;
  function resize(n: number, final = false) {
    const value = panelWidth(n);
    if (!final) {
      dragging.set(value);
      return;
    }
    expandedChat.set(false);
    if (value !== prefs().rightPanelWidth)
      edit(() => {
        prefs().rightPanelWidth = value;
      });
    dragging.set(null);
  }
  function release(tool: ReferenceTool, token: number, alreadyClosed = false) {
    const current = panes.get(tool);
    if (!current || current.token !== token) return;
    panes.delete(tool);
    tokens.update((values) => ({ ...values, [tool]: 0 }));
    if (!alreadyClosed) current.handle.close();
  }
  function set(tool: WritingTool | "", retainWidth = false) {
    dragging.set(null);
    warning.set("");
    if (selected() === tool) return;
    edit(() => {
      prefs().rightPanel = tool;
      if (tool && !retainWidth)
        prefs().rightPanelWidth = panelWidth(prefs().rightPanelWidth, tool);
    });
  }
  function close() {
    if (flush()) set("");
  }
  function show(tool: WritingTool, retainWidth = false) {
    if (!ready() || nav.shelf() || !flush()) return;
    if (isReferenceTool(tool)) {
      const previous = panes.get(tool);
      if (previous) {
        previous.handle.activateMain?.();
        release(tool, previous.token);
      }
    }
    nav.enter();
    set(tool, retainWidth);
    if (tool === "故事线" && !stories.active())
      stories.openRail(() => show("故事线"));
  }
  function toggle(tool: WritingTool) {
    if (active() === tool) close();
    else show(tool);
  }
  function open(tool: ReferenceTool, draw: (token: number) => unknown) {
    if (active() !== tool || !flush() || panes.has(tool)) return;
    const token = ++sequence,
      owner = b();
    try {
      const handle = disk.pane(
        tool,
        () => draw(token),
        undefined,
        () => release(tool, token, true),
        tool + "《" + owner.name + "》",
        flush,
      );
      panes.set(tool, { token, owner, handle });
      tokens.update((values) => ({ ...values, [tool]: token }));
      set("");
    } catch {
      warning.set("独立窗口打开失败，已保留侧栏");
    }
  }
  const current = (name: ReferenceTool, token: number) =>
    tokens()[name] === token && panes.get(name)?.owner === b() && !nav.shelf();
  const focusMain = (name: ReferenceTool) =>
    panes.get(name)?.handle.activateMain?.();
  function dismiss(name: ReferenceTool, token: number) {
    if (current(name, token) && flush()) release(name, token);
  }
  effect(() => {
    const owner = b(),
      away = nav.shelf() || !ready();
    untracked(() => {
      for (const [tool, item] of panes)
        if (away || item.owner !== owner) release(tool, item.token);
    });
  });
  effect(() => {
    if (reviewing())
      for (const item of panes.values()) {
        item.handle.activateMain?.();
        break;
      }
  });
  cleanup(() => {
    for (const [tool, item] of panes) release(tool, item.token);
  });
  return {
    active,
    selected,
    width,
    expandedChat,
    resize,
    cancelResize: () => dragging.set(null),
    warning,
    close,
    show,
    // WritingEditor changes only the active tool for a plot selection.
    // WritingRightPanel enforces 560 points only on a rail click.
    showBinding: (tool: "时间线" | "故事线") => show(tool, true),
    toggle,
    open,
    current,
    focusMain,
    dismiss,
  };
}
