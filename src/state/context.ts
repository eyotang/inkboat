import { mayReferenceShared } from "../core/inspiration";
import { createResourceForm } from "./piResourceForm";
import {createMentions} from "./agentMentions";
import {createPiResources} from "./piResources";
import type {Desktop} from "../persistence/ports";
import {createSkills} from "./skills";
import { signal, computed, effect, untracked } from "nsh";
import type { Session } from "./session";
import { describe } from "../core/character";
import { cardLabels, cardText, matchesNoteTag, type Card } from "../core/cards";
export const fields = ["记忆", "故事状态", "技能指令"] as const;
type Key = (typeof fields)[number];
export function createContext(
  session: Session,
  invalidate: () => void,
  disk?: Desktop,
) {
  const {b,edit,ready,provenance}=session;
  const mentions=createMentions(session,invalidate);
  const skills=createSkills(session,invalidate,disk);
  const file = signal<{ name: string; content: string } | null>(null);
  const open = signal(false),
    selected = signal<Key[]>([]),
    resources = signal<Card[]>([]);
  const bookCards = () =>
    b().cards.filter(
      (x) => !x.removed && provenance.allowed(b(),x) && (x.content.trim() || describe(x.character)),
    );
  const sharedNotes = () => session.data().inspirations.filter(mayReferenceShared);
  // Keep checking even after consume() clears the composer for a pending request.
  const watches = new Set<() => void>();
  effect(() => {
    session.data();
    untracked(() => { for (const check of watches) check(); });
  });
  function watchShared(controller: AbortController) {
    const notes = resources().filter(c => session.data().inspirations.includes(c));
    const owner = b(), id = owner.localBookId;
    const check = () => {
      if (owner !== b() || owner.localBookId !== id || notes.some(c => !mayReferenceShared(c) ||
          !session.data().inspirations.includes(c))) controller.abort();
    };
    if (notes.length) watches.add(check);
    return {
      active: notes.length > 0,
      verify() { if (notes.length) check(); controller.signal.throwIfAborted(); },
      release() { watches.delete(check); },
    };
  }
  const choices = () => [...bookCards(), ...sharedNotes(), ...catalog.cards()];
  const catalog=createPiResources(session,disk,()=>{
    resources.set(resources().filter(row=>choices().includes(row)));
    invalidate();
  });
  // Keep drafts across overlay unmounts, never across a restored book
  // that happens to have the same title or numeric ID.
  const forms = new WeakMap<ReturnType<typeof b>, Map<number, ReturnType<typeof createResourceForm>>>();
  function resourceForm() {
    const owner = b();
    let drafts = forms.get(owner);
    if (!drafts) forms.set(owner, drafts = new Map());
    let form = drafts.get(owner.localBookId);
    if (!form) {
      form = createResourceForm(catalog);
      drafts.set(owner.localBookId, form);
    }
    return form;
  }
  // Shared notes can be withdrawn from another page. A preview prepared
  // before withdrawal must not remain sendable, even with the same title.
  effect(() => {
    const picked = resources();
    if (!picked.length) return;
    const allowed = new Set(choices());
    const kept = picked.filter(row => allowed.has(row));
    if (kept.length === picked.length) return;
    resources.set(kept);
    untracked(invalidate);
  });
  const cards=()=>[...bookCards(),...catalog.cards()];
  const query = signal("");
  const labels = computed<Map<Card, string>>(() => cardLabels(choices()));
  const visible = () => {
    const term = query().trim().toLowerCase();
    return choices().filter(
      (c) =>
        resources().includes(c) ||
        !term ||
        (c.kind === "灵感" && matchesNoteTag(c, term)) ||
        catalog.matchesTag(c, term) ||
        [c.title, c.kind, c.content, describe(c.character)].some((s) =>
          s.toLowerCase().includes(term),
        ),
    );
  };
  const value = (k: Key) => b().agentContext[k];
  function update(k: Key, v: string) {
    if (!ready()) return;
    edit(() => {
      b().agentContext[k] = v;
    });
    invalidate();
  }
  function toggle(k: Key) {
    selected.set(
      selected().includes(k)
        ? selected().filter((x) => x !== k)
        : [...selected(), k],
    );
    invalidate();
  }
  function choose(c: Card) {
    if (!choices().includes(c)) return;
    resources.set(
      resources().includes(c)
        ? resources().filter((x) => x !== c)
        : [...resources(), c],
    );
    invalidate();
  }
  function attach(text: string) {
    const input: Record<string, unknown> = {};
    const message=JSON.parse(text);
    const references=mentions.references(message.本轮);
    if(references.length)input.引用=references;
    const skill=skills.active();
    if(skill)input.技能={名称:skill.name,正文:skill.body};
    if (file()) input.文件 = file();
    for (const k of selected()) if (value(k).trim()) input[k] = value(k);
    const refs = choices()
      .filter((c) => resources().includes(c))
      .map((c) => ({
        类别: c.kind,
        标题: c.title,
        内容: [cardText(c), describe(c.character)].filter(Boolean).join("\n"),
      }));
    if (refs.length) input.写作资源 = refs;
    return Object.keys(input).length
      ? JSON.stringify({ ...message, 本轮参考: input })
      : text;
  }
  function consume() {
    const owner = b(), id = owner.localBookId;
    const prior = {
      mentions:mentions.picks(),
      skill: skills.active(),
      query: query(),
      keys: selected(),
      cards: resources(),
      file: file(),
      open: open(),
    };
    reset(false);
    return () => {
      if (b() !== owner || owner.localBookId !== id) return;
      mentions.restore(prior.mentions);
      skills.restore(prior.skill);
      query.set(prior.query);
      selected.set(prior.keys);
      resources.set(prior.cards.filter(c=>choices().includes(c)));
      file.set(prior.file);
      open.set(prior.open);
    };
  }
  function reset(all=true) {
    if(all)skills.reset();else skills.clear();
    query.set("");
    file.set(null);
    selected.set([]);
    resources.set([]);
    mentions.picks.set([]);
    open.set(false);
  }
  return {
    mentions,
    catalog,
    materialCards:()=>b().cards.filter(c=>!c.removed&&provenance.allowed(b(),c)),
    choices,
    sharedNotes,
    watchShared,
    resourceForm,
    bookCards,
    skills,
    query,
    visible,
    labels,
    consume,
    file,
    open,
    selected,
    resources,
    cards,
    value,
    update,
    toggle,
    choose,
    attach,
    reset,
  };
}
