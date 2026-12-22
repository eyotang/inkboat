import type { Desktop } from "../persistence/ports";
import {
  readStyleCompanions,
  readSkillPackage,
  skillFileLimit,
  skillInFolder,
  skillMarkdown,
} from "../core/skillFile";
import { builtInSkills, matchesSkill } from "../core/agentSkills";
import { signal } from "nsh";
import type { Session } from "./session";
import { validSkill, type Skill, type SkillFile } from "../core/skills";
export function createSkills(
  { b, edit, ready }: Session,
  invalidate: () => void,
  disk?: Desktop,
) {
  const open = signal(false),
    selected = signal<Skill | null>(null),
    draft = signal(false),
    name = signal(""),
    summary = signal(""),
    body = signal(""),
    files = signal<SkillFile[]>([]),
    original = signal<Skill | null>(null),
    deleting = signal<Skill | null>(null),
    error = signal("");
  const reading = signal(false);
  const builtin = (s: Skill) => builtInSkills.some((x) => x.name === s.name);
  let generation = 0;
  async function load(folder = false, includeFiles = false) {
    if (!disk || !ready() || reading()) return;
    const owner = b(),
      tick = ++generation;
    reading.set(true);
    error.set("");
    try {
      let source,
        folderRows: Parameters<typeof readStyleCompanions>[0] | undefined;
      if (folder) {
        folderRows = await disk.pickSkillFolder?.();
        if (!folderRows?.length) return;
        source = skillInFolder(folderRows);
      } else {
        const item = await disk.pick();
        if (!item) return;
        if (!/\.md$/i.test(item.name)) throw Error("请选择 Markdown 技能文件");
        source = { size: item.file?.size ?? 0, file: item.file };
      }
      if (tick !== generation || b() !== owner || !ready()) return;
      if (!source.file || source.size > skillFileLimit)
        throw Error("技能文件无法读取或超过 800 KB");
      const item = skillMarkdown(await source.file.text());
      if (tick !== generation || b() !== owner || !ready()) return;
      const companions = folderRows
        ? await (includeFiles ? readSkillPackage : readStyleCompanions)(
            folderRows,
          )
        : [];
      if (tick !== generation || b() !== owner || !ready()) return;
      start(null);
      name.set(item.name);
      summary.set(item.summary);
      body.set(item.body);
      files.set(companions);
    } catch (e) {
      if (tick === generation && b() === owner)
        error.set(e instanceof Error ? e.message : "技能文件无法读取");
    } finally {
      if (tick === generation) reading.set(false);
    }
  }
  const list = () => b().skills;
  const available = () => [
    ...list(),
    ...builtInSkills.filter(
      (builtin) => !list().some((x) => x.name === builtin.name),
    ),
  ];
  const active = () => {
    const item = selected();
    return item?.enabled && available().includes(item) ? item : null;
  };
  function choose(item: Skill | null) {
    if (item && (!item.enabled || !available().includes(item))) return;
    selected.set(item);
    invalidate();
  }
  function cancel() {
    if (reading()) {
      generation++;
      reading.set(false);
    }
    draft.set(false);
    files.set([]);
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
    files.set(item?.files?.slice() ?? []);
    draft.set(true);
  }
  function replace(old: Skill | null, next: Skill | null) {
    const builtInSource = old && builtInSkills.some((x) => x === old);
    if (!ready() || (old && !builtInSource && !list().includes(old))) return;
    if (
      next &&
      (!validSkill(next) ||
        (old?.name !== next.name &&
          builtInSkills.some((x) => x.name === next.name)) ||
        list().some((s) => s !== old && s.name === next.name))
    ) {
      error.set("名称不可重复或含空格、斜线，请填写名称和技能正文");
      return;
    }
    if (old && selected() === old) choose(null);
    edit(() => {
      const items = list();
      if (old && !builtInSource)
        items.splice(items.indexOf(old), 1, ...(next ? [next] : []));
      else if (next) items.push(next);
    });
    cancel();
  }
  function reset() {
    generation++;
    reading.set(false);
    cancel();
    selected.set(null);
    open.set(false);
  }
  return {
    open,
    list,
    builtin,
    reading,
    load,
    matches: (query: string) =>
      available().filter((item) => matchesSkill(item, query)),
    builtins: () => builtInSkills.filter((row) => available().includes(row)),
    active,
    choose,
    draft,
    name,
    summary,
    body,
    files,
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
          ...(files().length
            ? { files: files().map(({ path, content }) => ({ path, content })) }
            : {}),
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
