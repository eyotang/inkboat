import { signal } from "nsh";
import type { Session } from "./session";
import { validSkill, type Skill } from "../core/skills";
export function createSkills(
  { b, edit, ready }: Session,
  invalidate: () => void,
) {
  const open = signal(false),
    selected = signal<Skill | null>(null),
    draft = signal(false),
    name = signal(""),
    summary = signal(""),
    body = signal(""),
    original = signal<Skill | null>(null),
    deleting = signal<Skill | null>(null),
    error = signal("");
  const list = () => b().skills;
  const active = () => {
    const item = selected();
    return item?.enabled && list().includes(item) ? item : null;
  };
  function choose(item: Skill | null) {
    if (item && (!item.enabled || !list().includes(item))) return;
    selected.set(item);
    invalidate();
  }
  function cancel() {
    draft.set(false);
    original.set(null);
    deleting.set(null);
    error.set("");
  }
  function start(item: Skill | null) {
    cancel();
    original.set(item);
    name.set(item?.name ?? "");
    summary.set(item?.summary ?? "");
    body.set(item?.body ?? "");
    draft.set(true);
  }
  function replace(old: Skill | null, next: Skill | null) {
    if (!ready() || (old && !list().includes(old))) return;
    if (
      next &&
      (!validSkill(next) ||
        list().some((s) => s !== old && s.name === next.name))
    ) {
      error.set("名称不可重复或含空格、斜线，请填写名称和技能正文");
      return;
    }
    if (old && selected() === old) choose(null);
    edit(() => {
      const items = list();
      if (old) items.splice(items.indexOf(old), 1, ...(next ? [next] : []));
      else if (next) items.push(next);
    });
    cancel();
  }
  function reset() {
    cancel();
    selected.set(null);
    open.set(false);
  }
  return {
    open,
    list,
    active,
    choose,
    draft,
    name,
    summary,
    body,
    restore: (item: Skill | null) => selected.set(item),
    clear: () => selected.set(null),
    deleting,
    error,
    cancel,
    start,
    reset,
    save() {
      if (draft())
        replace(original(), {
          name: name().trim(),
          summary: summary(),
          body: body(),
          enabled: original()?.enabled ?? true,
        });
    },
    toggle(item: Skill) {
      replace(item, { ...item, enabled: !item.enabled });
    },
    remove() {
      const item = deleting();
      if (item) replace(item, null);
    },
  };
}
