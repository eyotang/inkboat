import { signal, computed, effect, cleanup } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import { indexMaterials } from "../core/materialIndex";
import type { Card } from "../core/cards";
import {
  referenceActions,
  referenceBranches,
  visibleBranches,
  virtual,
  type ReferenceKind,
  type ReferenceOwner,
} from "../core/referenceTree";
import { editReference, referenceText } from "../core/referenceTreeText";
import { createReferenceTreeAI } from "./referenceTreeAI";
import type { Desktop } from "../persistence/ports";
import { localCover } from "../core/catalog";
import { richRevision, richSame, type Revision } from "../core/referenceTreeRichTypes";

type Target = string | Card;
type Command = {
  point?: { x: number; y: number };
  owner: ReferenceOwner;
  target: Target;
  action: "menu" | "rename" | "delete" | "bind" | "move";
  chapter: ReferenceOwner["chapters"][number];
  before: string;
};
type Editor = { selected?: Card; query: string; collapsed: Set<string> };
function tree(
  s: Session,
  run: Services["runLocal"],
  model: () => string,
  kind: ReferenceKind,
  disk: Pick<Desktop, "pick">,
) {
  const { b, edit, ready, provenance } = s;
  const memory = new WeakMap<ReferenceOwner, Editor>();
  const revision = signal(0);
  const notify = () => revision.update((v) => v + 1);
  const current = () => {
    revision();
    let state = memory.get(b());
    if (!state) {
      state = { query: "", collapsed: new Set() };
      memory.set(b(), state);
    }
    return state;
  };
  const width = signal(160);
  const title = signal(""),
    notice = signal("");
  const command = signal<Command | null>(null);
  const rows = computed(() => referenceBranches(b(), kind));
  const query = () => current().query;
  const collapsed = (id: string) =>
    !query().trim() && current().collapsed.has(id);
  const visible = computed(() =>
    visibleBranches(rows(), query(), current().collapsed),
  );
  const folder = (id: string) =>
    referenceBranches(b(), kind).find((r) => r.id === id);
  const valid = (card?: Card) =>
    !!card && b().cards.includes(card) && !card.removed && card.kind === kind;
  const active = () => {
    const card = current().selected;
    return valid(card) ? card : rows().find((r) => r.items.length)?.items[0];
  };
  const parent = (c?: Card) =>
    rows().find((r) => c && r.items.includes(c))?.id ?? virtual;
  // An older, hand-written card is addressed by a content-derived Agent ID.
  // Pin that identity before its text changes, respecting verified sources.
  function pin(c: Card) {
    if (
      c.materialId !== undefined ||
      c.referenceId !== undefined ||
      "singleBookRow" in c
    )
      return;
    const owner = b();
    const row = indexMaterials(
      owner,
      owner.cards.filter((card) => provenance.allowed(owner, card)),
    ).find((r) => r.card === c && !r.edge);
    if (row && Number.isSafeInteger(Number(row.id)))
      c.materialId = Number(row.id);
  }
  const ai = createReferenceTreeAI(s, run, model, active, notice, pin);
  const close = () => {
    command.set(null);
    notice.set("");
  };
  function clear() {
    close();
    ai.reset();
  }
  let last: ReferenceOwner | undefined;
  effect(() => {
    const owner = b();
    if (last !== owner) {
      last = owner;
      clear();
    }
  });
  cleanup(() => ai.reset());
  function actions() {
    const owner = b();
    return referenceActions(owner, kind, (c, change) =>
      provenance.updateGroup(owner, c, change),
    );
  }
  const select = (c: Card) => {
    if (!valid(c)) return;
    if (c !== active()) clear();
    current().selected = c;
    notify();
  };
  function reveal(id?: string, card?: Card) {
    const state = current();
    state.query = "";
    const seen = new Set();
    const all = referenceBranches(b(), kind);
    if (card) id = all.find((f) => f.items.includes(card))?.id;
    while (id && id !== "0" && !seen.has(id)) {
      seen.add(id);
      state.collapsed.delete(id);
      id = all.find((f) => f.id === id)?.parent;
    }
    notify();
  }
  function add(id?: string) {
    if (!ready()) return;
    clear();
    let card: Card | undefined;
    edit(() => {
      card = actions().add(id);
    });
    if (card) {
      select(card);
      reveal(undefined, card);
    }
  }
  function newFolder(id?: string) {
    if (!ready()) return;
    close();
    let created: string | undefined;
    edit(() => {
      created = actions().folder(id);
    });
    if (created) {
      reveal(created);
      open(created, "rename");
    }
  }
  function update(
    c: Card | undefined,
    field: "title" | "content" | "raw" | "type",
    value: string,
  ) {
    if (!ready() || !c || c !== active() || !valid(c)) return;
    if (field === "type" && !/^[0-5]$/.test(value)) return;
    if (field === "content" && referenceText(c) === value) return;
    ai.reset();
    notice.set("");
    edit(() => {
      pin(c);
      if (field === "title") c.title = value;
      else if (field === "type") c.world = { ...c.world, type: Number(value) };
      else if (field === "raw") {
        c.content = value;
        (c.material ??= {}).plainHtml = false;
      } else if (!editReference(c, value))
        notice.set("当前格式需要使用源码编辑，原文已保留");
    });
  }
  function reorder(target: Target, dest: Target) {
    if (!ready()) return;
    close();
    edit(() => actions().reorder(target, dest));
    if (typeof target !== "string") reveal(undefined, target);
  }
  function version(target: Target) {
    if (typeof target !== "string")
      return valid(target)
        ? JSON.stringify([target.title, target.content, parent(target)])
        : "";
    const fresh = referenceBranches(b(), kind);
    const index = fresh.findIndex((f) => f.id === target);
    if (index < 0) return "";
    const branch = fresh[index];
    let end = index + 1;
    while (end < fresh.length && fresh[end].depth > branch.depth) end++;
    return JSON.stringify(
      fresh
        .slice(index, end)
        .map((f) => [
          f.id,
          f.title,
          f.items.map((c) => [b().cards.indexOf(c), c.title]),
        ]),
    );
  }
  function open(
    target: Target,
    action: Command["action"] = "menu",
    point?: Command["point"],
  ) {
    const before = version(target);
    if (!before || !ready()) return;
    const chapter = s.c();
    title.set(
      typeof target === "string" ? (folder(target)?.title ?? "") : target.title,
    );
    notice.set("");
    command.set({
      owner: b(),
      target,
      action,
      point,
      chapter,
      before:
        action === "bind" ? before + JSON.stringify(chapter.prosePlan) : before,
    });
  }
  function confirm() {
    const cmd = command();
    if (!cmd || !ready()) return;
    const { target, owner, action, chapter, before } = cmd;
    if (
      owner !== b() ||
      before !==
        version(target) +
          (action === "bind" ? JSON.stringify(chapter.prosePlan) : "") ||
      (action === "bind" && chapter !== s.c())
    ) {
      close();
      notice.set("资料或章节已变化，请重新确认");
      return;
    }
    if (action === "rename") {
      const name = title().trim();
      if (!name) {
        notice.set("请填写名称");
        return;
      }
      edit(() => {
        if (typeof target === "string") actions().rename(target, name);
        else {
          pin(target);
          target.title = name;
        }
      });
    } else if (action === "delete") {
      edit(() => {
        if (typeof target === "string") actions().remove(target);
        else target.removed = true;
      });
      ai.reset();
    } else if (
      action === "bind" &&
      typeof target !== "string" &&
      kind === "大纲"
    ) {
      const summary = referenceText(target).trim();
      if (!summary || !b().chapters.includes(chapter)) {
        notice.set(!summary ? "当前大纲内容为空，无法绑定" : "请先选择章节");
        return;
      }
      edit(() => {
        chapter.prosePlan = {
          detail: "",
          expanded: false,
          ...chapter.prosePlan,
          summary,
          outlineSource: "user",
        };
      });
      close();
      notice.set("已将当前大纲绑定到章节摘要");
      return;
    }
    close();
  }
  const tokens = new WeakMap<object, string>();
  let serial = 0;
  function token(obj: object) {
    if (!tokens.has(obj)) tokens.set(obj, String(++serial));
    return tokens.get(obj)!;
  }
  function payload(target: Target) {
    return (
      "ref/" +
      kind +
      "/" +
      token(b()) +
      "/" +
      (typeof target === "string" ? "f/" + target : "c/" + token(target))
    );
  }
  function drop(dest: Target, value: unknown) {
    if (typeof value !== "string" || !version(dest)) return;
    for (const f of rows()) {
      const item =
        payload(f.id) === value
          ? f.id
          : f.items.find((c) => payload(c) === value);
      if (item !== undefined) return reorder(item, dest);
    }
  }
  let mount = 0;
  function draft(card: Card) {
    const owner=b(), token=mount;
    let before=richRevision(card);
    const current=()=>token===mount && owner===b() && valid(card) && active()===card && richSame(card,before);
    function save(next:Revision) {
      if(!ready()||!current())return false;
      if(richSame(card,next))return true;
      ai.reset();
      notice.set("");
      before=next;
      edit(()=>{
        pin(card);
        card.content=next.content;
        (card.material??={}).plainHtml=next.plain;
      });
      return true;
    }
    return {card,current,save};
  }
  async function picture() {
    const item=await disk.pick();
    if (!item) return;
    if(!item.file||(item.file.size??0)>2*1024*1024)throw Error();
    return localCover(new Uint8Array(await item.file.arrayBuffer()));
  }
  function attach() {
    const token = ++mount;
    return () =>
      queueMicrotask(() => {
        if (token === mount) clear();
      });
  }
  return {
    attach,
    draft,
    picture,
    kind,
    width,
    query,
    rows,
    visible,
    collapsed,
    active,
    valid,
    folder,
    parent,
    select,
    add,
    newFolder,
    update,
    command,
    title,
    open,
    confirm,
    close,
    notice,
    reorder,
    payload,
    drop,
    ai,
    toggle: (id: string) => {
      const set = current().collapsed;
      if (set.has(id)) set.delete(id);
      else set.add(id);
      notify();
    },
    search: (value: string) => {
      current().query = value;
      notify();
    },
    reset: clear,
  };
}
export type ReferenceTreeState = ReturnType<typeof tree>;
export function createReferenceTrees(
  s: Session,
  run: Services["runLocal"],
  model: () => string,
  disk: Pick<Desktop, "pick">,
) {
  return {
    大纲: tree(s, run, model, "大纲",disk),
    设定: tree(s, run, model, "设定",disk),
  };
}
