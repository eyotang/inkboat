import { signal } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Card } from "../core/cards";
import type { ActorEdge } from "../core/characterCanvas";
import { indexMaterials } from "../core/materialIndex";
import {
  assignGroup,
  cardKind,
  conflicts,
  entity,
  loreForm,
  loreGroup,
  loreGroups,
  loreItems,
  lorePrompt,
  loreStamp,
  loose,
  matchesLore,
  removeLore,
  reserveLoreId,
  writeLore,
  type LoreBook,
  type LoreGroup,
  type LoreItem,
  type LoreKind,
  type LoreForm,
  type PolishField,
} from "../core/writingLore";

type Draft = { form: LoreForm; before: string; item?: LoreItem };
export type ActorDraft = {
  edge: ActorEdge;
  stamp: string;
  label: string;
  reverse?: string;
  type: string;
};
type Question = { label: string; detail: string; run: () => void };
type Undo = { card: Card; after: string; before: string };

function createEditor(
  session: Session,
  book: LoreBook,
  kind: LoreKind,
  workflow: boolean,
  run: Services["runLocal"],
  model: () => string,
) {
  const { edit, provenance } = session;
  const character = kind === "角色",
    label = cardKind(kind);
  const picked = signal<LoreItem | undefined>(undefined),
    draft = signal<Draft | undefined>(undefined),
    query = signal(""),
    message = signal(""),
    question = signal<Question | null>(null),
    composing = signal(false);
  const collapsed = signal<string[]>([]),
    busy = signal<PolishField | null>(null),
    undo = signal<Partial<Record<PolishField, Undo>>>({});
  const available = () => session.ready() && session.b() === book;
  const items = () => {
    session.data();
    return loreItems(book, kind);
  };
  const groups = () => {
    session.data();
    return loreGroups(book, kind);
  };
  const group = (key: string) => groups().find((g) => g.key === key);
  const matches = () =>
    items().filter((c) => matchesLore(book, kind, c, query(), workflow));
  const active = () => {
    const d = draft();
    if (d) return d.item;
    const list = items(),
      item = picked();
    return item !== undefined && list.includes(item) ? item : list[0];
  };
  const form = () => draft()?.form ?? loreForm(book, kind, active());
  const warning = () => (character ? conflicts(book, active(), form()) : "");
  const dirty = () => !!draft();
  const creating = () => dirty() && active() === undefined;
  const say = (text: string) => {
    message.set(text);
    return false;
  };
  const fresh = (item: LoreItem, before: string) =>
    available() && items().includes(item) && loreStamp(book, item) === before;
  function change<K extends keyof LoreForm>(key: K, value: LoreForm[K]) {
    if (!available() || value === form()[key]) return;
    const item = active();
    const d = draft() ?? {
      item,
      form: form(),
      before: item === undefined ? "" : loreStamp(book, item),
    };
    draft.set({ ...d, form: { ...d.form, [key]: value } });
    message.set("");
  }
  function pin(card: Card) {
    if (card.referenceId !== undefined || card.materialId !== undefined) return;
    // The agent addresses older local cards by a hash of their original text.
    const cards = book.cards.filter((c) => provenance.allowed(book, c));
    const id = indexMaterials(book, cards).find(
      (x) => x.card === card && x.entity === entity(kind),
    )?.id;
    if (id !== undefined && Number.isSafeInteger(Number(id)))
      card.materialId = Number(id);
  }
  const reveal = (key: string) =>
    collapsed.set(collapsed().filter((k) => k !== key));
  function save() {
    if (!available() || composing()) return false;
    const d = draft();
    if (!d) return true;
    if (!d.form.title.trim())
      return say(character ? "请填写姓名" : "请填写设定名称");
    if (d.item !== undefined && !fresh(d.item, d.before))
      return say("资料已在别处修改，请取消编辑后重新核对");
    const g = group(d.form.group);
    if (!g) return say("分组已变更，请重新选择");
    let saved: Card | undefined;
    try {
      edit(() => {
        const apply = () => {
          saved = writeLore(book, kind, d.item, d.form, g);
        };
        if (typeof d.item === "object") {
          pin(d.item);
          provenance.updateGroup(book, d.item, apply);
        } else apply();
      });
    } catch (e) {
      return say(e instanceof Error ? e.message : "保存失败");
    }
    if (!saved) return false;
    picked.set(saved);
    draft.set(undefined);
    reveal(g.key);
    message.set(workflow ? label + "已保存" : "");
    return true;
  }
  let request: AbortController | undefined;
  function stop() {
    request?.abort();
    request = undefined;
    busy.set(null);
  }
  function discard() {
    stop();
    draft.set(undefined);
    message.set("");
    question.set(null);
  }
  const flush = () => !dirty() || (!workflow && save());
  function proceed(next: () => void) {
    if (!available() || composing()) return;
    if (flush()) {
      stop();
      next();
    } else if (workflow)
      question.set({
        label: "放弃更改",
        detail: "当前" + label + "尚未保存，确定放弃这些更改？",
        run() {
          discard();
          next();
        },
      });
  }
  function pick(item: LoreItem) {
    if (active() === item) return;
    proceed(() => {
      if (!items().includes(item)) return;
      message.set("");
      picked.set(item);
    });
  }
  function add(g?: LoreGroup) {
    proceed(() => {
      const target = g ?? (workflow ? loose : groups()[0]);
      if (!group(target.key)) return;
      query.set("");
      message.set("");
      draft.set({
        form: {
          ...loreForm(book, kind),
          group: target.key,
          title: workflow ? "" : "新" + label,
        },
        before: "",
      });
      if (!workflow) save();
    });
  }
  function remove(item: LoreItem) {
    if (composing() || !available() || !items().includes(item)) return;
    const before = loreStamp(book, item);
    question.set({
      label: "删除" + label,
      detail:
        "将「" +
        loreForm(book, kind, item).title +
        "」移至回收站？" +
        (dirty() && active() === item ? "未保存的编辑将被放弃。" : ""),
      run() {
        if (!fresh(item, before)) {
          say("资料已变更，请重新核对");
          return;
        }
        if (active() === item) {
          discard();
          picked.set(undefined);
        }
        try {
          edit(() => {
            if (typeof item === "object") pin(item);
            removeLore(book, item);
          });
        } catch (e) {
          say(e instanceof Error ? e.message : "无法删除");
        }
      },
    });
  }
  const members = (g: LoreGroup) =>
    book.cards.filter(
      (c) => c.kind === label && loreGroup(book, kind, c).key === g.key,
    );
  function updateGroup(g: LoreGroup | undefined, name: string | null) {
    if (composing() || !available()) return false;
    if (g && (g.key === loose.key || group(g.key)?.title !== g.title))
      return say("分组已变更，请重新核对");
    const title = name?.trim();
    if (name !== null && !title) return say("请填写分组名称");
    if (
      title &&
      groups().some((other) => other.key !== g?.key && other.title === title)
    )
      return say("分组名称已存在");
    if (!workflow && !flush()) return false;
    const id = g?.id ?? reserveLoreId(book),
      target = title ? { title, key: "id:" + id, id } : loose;
    const affected = g ? members(g) : [];
    const d = draft();
    if (d?.item !== undefined && !fresh(d.item, d.before))
      return say("资料已变更，请重新核对");
    edit(() => {
      const list = ((book.materials ??= {}).groups ??= []);
      const at = list.findIndex(
        (v) => v.entity === entity(kind) && v.id === id,
      );
      if (title)
        list.splice(at < 0 ? list.length : at, at < 0 ? 0 : 1, {
          entity: entity(kind),
          id,
          title,
        });
      else if (at >= 0) list.splice(at, 1);
      for (const card of affected)
        provenance.updateGroup(book, card, () => assignGroup(card, target));
    });
    if (d)
      draft.set({
        ...d,
        before: d.item === undefined ? "" : loreStamp(book, d.item),
        form: {
          ...d.form,
          group: d.form.group === g?.key || !g ? target.key : d.form.group,
        },
      });
    reveal(target.key);
    message.set("");
    return true;
  }
  function removeGroup(g: LoreGroup) {
    question.set({
      label: "删除分组",
      detail: "删除分组「" + g.title + "」？组内" + label + "将移至未分组。",
      run() {
        updateGroup(g, null);
      },
    });
  }
  function move(item: LoreItem, to: LoreGroup) {
    if (
      !available() ||
      query().trim() ||
      composing() ||
      !items().includes(item) ||
      !flush() ||
      group(to.key)?.title !== to.title
    )
      return;
    if (typeof item === "number") {
      picked.set(item);
      change("group", to.key);
      save();
      return;
    }
    edit(() => provenance.updateGroup(book, item, () => assignGroup(item, to)));
    reveal(to.key);
  }
  function polish(key: PolishField) {
    if (busy() || !flush() || !available()) return;
    const card = active(),
      f = form(),
      code = model();
    if (typeof card !== "object" || !provenance.allowed(book, card))
      return say("请先核实资料归属");
    if (!code) return say("请先设置写作模型");
    const before = loreStamp(book, card),
      prompt = lorePrompt(f, key, session.data().promptEdits);
    question.set({
      label: "确认发送",
      detail: "将以下内容交给 " + code + "，完成后可撤销。\n" + prompt.input,
      async run() {
        if (
          !fresh(card, before) ||
          active() !== card ||
          dirty() ||
          !provenance.allowed(book, card) ||
          code !== model()
        )
          return void say("资料或模型已变更，请重新确认");
        const controller = new AbortController();
        request = controller;
        busy.set(key);
        try {
          const response = await run(code, prompt.messages?.user ?? prompt.input, "自定义", {
            ...(prompt.messages ? {system: prompt.messages.system, workflowScene: "参考面板润色"} : {}),
            temperature: prompt.temperature,
            signal: controller.signal,
            recordBook: book,
          });
          if (controller.signal.aborted) return;
          if (
            !fresh(card, before) ||
            active() !== card ||
            dirty() ||
            composing() ||
            !provenance.allowed(book, card)
          )
            return void say("编辑内容已变更，已保留手稿");
          const output = response.output.trim();
          if (!output) return void say("没有生成内容");
          change(key, output);
          if (save())
            undo.set({
              ...undo(),
              [key]: { card, after: form()[key], before: f[key] },
            });
        } catch {
          if (!controller.signal.aborted) say("生成已取消或失败，原文未改动");
        } finally {
          if (request === controller) stop();
        }
      },
    });
  }
  function canUndo(key: PolishField) {
    const v = undo()[key];
    return !!v && v.card === active() && v.after === form()[key] && !busy();
  }
  function revert(key: PolishField) {
    if (!canUndo(key) || !flush()) return;
    change(key, undo()[key]!.before);
    if (save()) undo.set({ ...undo(), [key]: undefined });
  }
  return {
    book,
    graph: signal(false),
    graphDraft: signal<ActorDraft | null>(null),
    kind,
    workflow,
    character,
    label,
    items,
    matches,
    query,
    active,
    form,
    warning,
    groups,
    group,
    collapsed,
    add,
    pick,
    save,
    dirty,
    creating,
    change,
    remove,
    question,
    discard,
    composing,
    flush,
    message,
    updateGroup,
    removeGroup,
    move,
    polish,
    revert,
    canUndo,
    stop,
    busy,
  };
}
export type LoreEditor = ReturnType<typeof createEditor>;
export function createWritingLore(
  session: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  // Preserve explicit workflow drafts while switching rail tabs, never across books.
  const cache = new WeakMap<LoreBook, Map<string, LoreEditor>>();
  return {
    editor(kind: LoreKind, workflow: boolean) {
      const owner = session.b();
      let map = cache.get(owner);
      if (!map) {
        map = new Map();
        cache.set(owner, map);
      }
      const key = kind + workflow;
      if (!map.has(key))
        map.set(key, createEditor(session, owner, kind, workflow, run, model));
      return map.get(key)!;
    },
  };
}
