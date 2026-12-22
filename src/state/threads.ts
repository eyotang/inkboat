import { signal, computed } from "nsh";
import {
  threadSearch,
  validThreadGroup,
  type ThreadHit,
} from "../core/threadGroups";
type GroupDialog = {
  mode: "新建分组" | "重命名分组" | "删除分组";
  name: string;
};
import type { Session } from "./session";
export function createThreads(
  { b, edit, ready }: Session,
  busy: () => boolean,
  select: (id: string) => void,
  current: () => string,
  discard: (id: string) => void,
) {
  const opened = signal(false),
    query = signal(""),
    renaming = signal(false),
    title = signal(""),
    group = signal(""),
    filter = signal(""),
    trash = signal(false);
  const all = () =>
    b().runs.filter((r) => r.turn && !!r.turn.removed === trash());
  const names = computed(() =>
    Array.from(
      new Set([
        ...(b().threadGroups ?? []).map((g) => g.name),
        ...b().runs.flatMap((r) =>
          r.turn?.group && !r.turn.removed ? [r.turn.group] : [],
        ),
      ]),
    ),
  );
  const groups = () =>
    trash()
      ? Array.from(
          new Set(all().flatMap((r) => (r.turn?.group ? [r.turn.group] : []))),
        )
      : names();
  const hits = computed(() => threadSearch(all(), query(), filter()));
  const results = () => hits().map((hit) => hit.run);
  const location = signal<ThreadHit | null>(null);
  const focused = () => {
    const hit = location();
    return hit && !hit.run.turn?.removed && b().runs.includes(hit.run)
      ? hit
      : null;
  };
  const groupDialog = signal<GroupDialog | null>(null),
    groupName = signal(""),
    groupError = signal("");
  const draft = signal("");
  const draftGroup = () => {
    if (!draft()) return "";
    const id = current();
    return b().runs.some((r) => r.turn?.thread === id) ? "" : draft();
  };
  function clearDraft() {
    draft.set("");
    location.set(null);
  }
  function startIn(name: string) {
    if (!names().includes(name)) return;
    draft.set(name);
    if (collapsed(name)) toggleGroup(name);
  }
  function collapsed(name: string) {
    return !!b().threadGroups?.find((item) => item.name === name)?.collapsed;
  }
  function ensureGroup(name: string) {
    if (!validThreadGroup(name)) return;
    const list = (b().threadGroups ??= []);
    let entry = list.find((item) => item.name === name);
    if (!entry) list.push((entry = { name }));
    return entry;
  }
  function toggleGroup(name: string) {
    if (!ready() || busy() || !names().includes(name)) return;
    edit(() => {
      const row = ensureGroup(name);
      if (row) row.collapsed = !row.collapsed;
    });
  }
  function beginGroup(mode: GroupDialog["mode"], name = "") {
    if (busy() || !ready() || (name && !names().includes(name))) return;
    groupDialog.set({ mode, name });
    groupName.set(name);
    groupError.set("");
  }
  function cancelGroup() {
    groupDialog.set(null);
    groupError.set("");
    groupName.set("");
  }
  function saveGroup() {
    const dialog = groupDialog();
    if (!dialog || busy() || !ready()) return;
    const previous = dialog.name,
      next = dialog.mode === "删除分组" ? "" : groupName().trim();
    if (previous && !names().includes(previous)) return cancelGroup();
    if (dialog.mode !== "删除分组") {
      if (!validThreadGroup(next))
        return groupError.set("请输入 1 至 40 字的分组名称");
      if (next !== previous && names().includes(next))
        return groupError.set("已有同名分组");
    }
    edit(() => {
      const existing = b().threadGroups?.find((item) => item.name === previous);
      if (!next)
        b().threadGroups = b().threadGroups?.filter(
          (item) => item.name !== previous,
        );
      else if (existing) existing.name = next;
      else ensureGroup(next);
      if (previous)
        for (const r of b().runs) {
          if (r.turn?.group === previous) r.turn.group = next || undefined;
        }
    });
    if (previous) {
      if (draft() === previous) draft.set(next);
      if (filter() === previous) filter.set(next);
      if (group() === previous) group.set(next);
    }
    cancelGroup();
  }
  function move(name: string) {
    if (!ready() || busy() || trash()) return;
    const rows = active();
    if (
      !rows.length ||
      (name && !validThreadGroup(name) && !names().includes(name))
    )
      return;
    edit(() => {
      if (name) ensureGroup(name);
      for (const r of rows) r.turn!.group = name || undefined;
    });
    filter.set("");
    group.set("");
  }
  const active = () => {
    const id = current();
    return all().filter((r) => r.turn!.thread === id);
  };
  function cancelRename() {
    title.set("");
    renaming.set(false);
  }
  function beginRename() {
    title.set(active()[0]?.turn?.title || "");
    renaming.set(true);
  }
  function rename() {
    const name = title().trim();
    if (
      !ready() ||
      busy() ||
      trash() ||
      !renaming() ||
      name.length > 80 ||
      /[\r\n]/.test(name)
    )
      return;
    const rows = active();
    if (!rows.length) return;
    edit(() => {
      for (const r of rows) r.turn!.title = name || undefined;
    });
    cancelRename();
  }
  function pin() {
    if (!ready() || busy() || trash()) return;
    const rows = active();
    if (!rows.length) return;
    const pinned = !rows[0].turn!.pinned;
    edit(() => {
      for (const r of rows) r.turn!.pinned = pinned;
    });
  }
  function reset() {
    cancelRename();
    cancelGroup();
    location.set(null);
    group.set("");
    filter.set("");
    query.set("");
    trash.set(false);
    opened.set(false);
  }
  function change(id: string, restore: boolean) {
    if (!ready() || busy() || trash() !== restore) return;
    const rows = all().filter((r) => r.turn!.thread === id);
    if (!rows.length) return;
    const wasCurrent = id === current();
    if (!restore) discard(id);
    edit(() => {
      for (const r of rows) r.turn!.removed = !restore;
    });
    if (restore || wasCurrent) select(restore ? id : "");
    filter.set("");
    query.set("");
    trash.set(false);
  }
  function assign() {
    move(group().trim());
  }
  return {
    opened,
    names,
    collapsed,
    toggleGroup,
    saveGroup,
    groupDialog,
    groupName,
    groupError,
    beginGroup,
    cancelGroup,
    draftGroup,
    startIn,
    restoreGroup: (name: string) =>
      draft.set(names().includes(name) ? name : ""),
    clearDraft,
    move,
    hits,
    focused,
    location,
    title,
    renaming,
    beginRename,
    cancelRename,
    rename,
    pin,
    query,
    group,
    groups,
    filter,
    trash,
    results,
    reset,
    change,
    assign,
    select,
  };
}
