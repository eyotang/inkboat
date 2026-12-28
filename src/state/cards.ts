import { inspirationCards, reviseInspiration } from "../core/inspiration";
import { bookLabel } from "../core/identity";
import type { Profile } from "../core/character";
import { signal, computed } from "nsh";
import {
  cardLabels,
  tagOf,
  noteTags,
  findCards,
  shiftCard,
  type Card,
  type Kind,
} from "../core/cards";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { createAssistant } from "./assistant";

export function createCards(
  { b, data, edit, ready, provenance, access }: Session,
  nav: Navigation,
  assistant: ReturnType<typeof createAssistant>,
) {
  const kind = signal<Kind>("大纲"),
    query = signal(""),
    removed = signal(false);
  const global = signal(false);
  const shared = () => global() && kind() === "提示词";
  const owner = () =>
    global() && kind() !== "灵感" ? data().books.find((x) => x.cards.includes(selected()!)) : b();
  const selected = signal<Card | null>(null);
  const collection = () => {
    if (shared()) return data().prompts;
    if (
      global() &&
      kind() === "灵感" &&
      selected() &&
      data().inspirations.includes(selected()!)
    )
      return data().inspirations;
    return owner()?.cards;
  };
  const active = () =>
    collection()?.find(
      (x) => x === selected() && x.kind === kind() && x.removed === removed(),
    );
  const editing = computed<boolean>(() => !!active());
  const synced = () => b().cards.find((x) => x.syncJot);
  function saveNote() {
    const content = b().jot;
    if (!content.trim() || !ready()) return;
    const tag = tagOf(content);
    const subject = content
      .replace(/(^|\s)#[^#\s]+(?=\s|$)/u, " ")
      .trim()
      .split(/\r?\n/)[0];
    const title = Array.from(subject || tag || "灵感速记")
      .slice(0, 24)
      .join("");
    edit(() => {
      const link = synced();
      if (link) {
        delete link.syncJot;
        if (!link.title || link.title === "灵感速记") link.title = title;
      } else
        b().cards.push({
          kind: "灵感",
          title,
          content,
          tag,
          removed: false,
          sparkUpdated: Date.now(),
        });
      b().jot = "";
    });
  }
  function sync() {
    edit(() => {
      const link = synced();
      if (link) {
        delete link.syncJot;
        return;
      }
      b().cards.push({
        syncJot: true,
        title: "灵感速记",
        kind: "灵感",
        tag: tagOf(b().jot),
        content: b().jot,
        removed: false,
      });
    });
  }
  const source = (card: Card) => {
    if (data().inspirations.includes(card)) return "全库灵感";
    const item = data().books.find((x) => x.cards.includes(card));
    return item && bookLabel(data(), item);
  };
  const tag = signal(""),
    sparkOpen = signal(false);
  const pool = () => {
    if (shared()) return data().prompts;
    if (!global()) return b().cards;
    return kind() === "灵感"
      ? inspirationCards(data())
      : data().books.flatMap((x) => x.cards);
  };
  const matches = () => findCards(pool(), kind(), query(), removed());
  const labels = computed<Map<Card, string>>(() =>
    cardLabels(
      pool().filter((c) => c.kind === kind() && c.removed === removed()),
    ),
  );
  const results = () =>
    matches().filter((c) => !tag() || noteTags(c).includes(tag()));
  const tags = () =>
    Array.from(
      new Set(
        matches()
          .flatMap(noteTags)
          .filter(Boolean),
      ),
    );
  function show(value: Kind) {
    tag.set("");
    sparkOpen.set(false);
    global.set(false);
    nav.enter();
    nav.section.set("参考");
    kind.set(value);
    query.set("");
    selected.set(null);
    removed.set(false);
  }
  function add() {
    edit(() => {
      const card = { kind: kind(), title: "", content: "", removed: false };
      (shared() ? data().prompts : b().cards).push(card);
      selected.set(card);
      query.set("");
      removed.set(false);
    });
  }
  function update(key: "title" | "content", value: string) {
    const card = active();
    if (!card || card.removed) return;
    edit(() => {
      if (card.kind === "灵感" && key === "content")
        reviseInspiration(card, value);
      else card[key] = value;
      if (card.syncJot && key === "content") owner()!.jot = value;
    });
  }
  function toggle() {
    const card = active();
    if (!card) return;
    edit(() => {
      delete card.syncJot;
      card.removed = !card.removed;
    });
    selected.set(null);
  }
  function move(step: 1 | -1) {
    const card = active();
    if (card) edit(() => shiftCard(collection()!, card, step));
  }
  function compose(text: string, selection = false, temperature?: number) {
    if (!selection) assistant.selection.reset();
    if (!ready()) return;
    nav.enter();
    assistant.review(null);
    assistant.idea.set(text, temperature, !selection);
    nav.section.set("模型草稿");
  }
  function shortcut(word: boolean) {
    if (
      !ready() ||
      nav.shelf() ||
      nav.panel() ||
      nav.richVisible() ||
      access.actionLocked()
    )
      return;
    if (word) show("词库");
    else compose(assistant.selection.capture(), true);
  }
  return {
    tag,
    tags,
    labels,
    editEvent(key: keyof import("../core/dates").EventFields, value: string) {
      const card = active();
      if (!card || card.removed || card.kind !== "时间线") return;
      edit(() => {
        card.event = { ...card.event, [key]: value };
      });
    },
    world(change: Partial<import("../core/world").World>) {
      const card = active();
      if (!card || card.removed || card.kind !== "设定") return;
      edit(() =>
        provenance.updateGroup(b(), card, () => {
          card.world = { type: 5, ...card.world, ...change };
        }),
      );
    },
    profile(change: Profile) {
      const card = active();
      if (!card || card.removed || card.kind !== "角色") return;
      edit(() =>
        provenance.updateGroup(b(), card, () => {
          card.character = { ...card.character, ...change };
        }),
      );
    },
    sparkOpen,
    shared,
    global,
    source,
    synced,
    saveNote,
    sync,
    kind,
    query,
    removed,
    selected,
    active,
    editing,
    results,
    show,
    add,
    update,
    characterTemplate: () => {
      const card = active();
      if (card?.kind === "角色" && !card.content && !card.removed)
        update(
          "content",
          "身份与外貌\n\n性格与口吻\n\n目标与动机\n\n困境与转折\n\n人物关系\n",
        );
    },
    toggle,
    move,
    shortcut,
    compose,
  };
}
