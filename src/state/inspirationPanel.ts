import {
  newInspiration,
  parseNote,
  recentInspirations,
  mayReferenceShared,
} from "../core/inspiration";
import { computed, signal, effect } from "nsh";
import { matchesNoteTag, noteTags, tagOf, type Card } from "../core/cards";
import { bookLabel } from "../core/identity";
import { resolvePrompt, promptMessages } from "../core/prompts/resolve";
import { createCards } from "./cards";
import { withoutTag } from "./inspiration";
import type { Services } from "./ports";

function date(stamp: number) {
  const d = new Date(stamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    "-" +
    pad(d.getMonth() + 1) +
    "-" +
    pad(d.getDate()) +
    " " +
    pad(d.getHours()) +
    ":" +
    pad(d.getMinutes())
  );
}
type CardArgs = Parameters<typeof createCards>;
export function createInspirationPanel(
  session: CardArgs[0],
  nav: CardArgs[1],
  assistant: CardArgs[2],
  run: Services["runLocal"],
  model: () => string,
) {
  const { b, data, edit, ready, provenance } = session;
  // Never hijack the selection, query or scope of the library's other card editors.
  const cards = createCards(session, nav, assistant);
  cards.kind.set("灵感");
  cards.global.set(true);
  const query = signal(""),
    tag = signal<string | null>(null),
    message = signal(""),
    focus = signal<Card | null>(null),
    draft = signal<{ card: Card; before: string; value: string } | null>(null),
    deleting = signal<{ card: Card; before: string } | null>(null),
    composing = signal(false),
    busy = signal(false);
  const expanded = signal<Card[]>([]);
  function toggle(card: Card) {
    expanded.set(
      expanded().includes(card)
        ? expanded().filter((c) => c !== card)
        : [...expanded(), card],
    );
  }
  const dates = new WeakMap<Card, number>();
  function displayTime(c: Card) {
    data();
    if (!dates.has(c)) dates.set(c, Date.now());
    return date(c.sparkUpdated ?? dates.get(c)!);
  }
  const recent = computed(() => recentInspirations(data()));
  const allTags = computed(() => [
    ...new Set(recent().flatMap(noteTags)),
  ]);
  const rows = computed(() => {
    const needle = query().trim().toLowerCase();
    return recent().filter(
      (c) =>
        (tag() === null || noteTags(c).includes(tag()!)) &&
        (!needle ||
          matchesNoteTag(c, needle) ||
          c.content.toLowerCase().includes(needle) ||
          displayTime(c).includes(needle)),
    );
  });
  const value = (card: Card) => {
    data();
    return draft()?.card === card ? draft()!.value : card.content;
  };
  const canEdit = (card: Card) =>
    ready() &&
    !card.removed &&
    card.kind === "灵感" &&
    (data().inspirations.includes(card) ||
      b().cards.includes(card));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const forget = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    draft.set(null);
  };
  function flush() {
    if (composing()) return false;
    const entry = draft();
    if (!entry) return true;
    const { card, before, value } = entry;
    if (!canEdit(card) || card.content !== before) {
      message.set("便签已在别处修改，请核对后放弃本次编辑");
      return false;
    }
    if (before !== value) {
      cards.selected.set(card);
      cards.update("content", parseNote(value).value);
      cards.selected.set(null);
    }
    forget();
    // Keep the just-edited note accessible even if the author removed its filter tag.
    if (tag() !== null && !noteTags(card).includes(tag()!)) tag.set(null);
    if (query().trim() && !rows().includes(card)) query.set("");
    return true;
  }
  function change(card: Card, text: string) {
    if (!canEdit(card)) return;
    const prior = draft();
    if (prior && prior.card !== card && !flush()) return;
    message.set("");
    draft.set({
      card,
      before: prior?.card === card ? prior.before : card.content,
      value: text,
    });
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, 600);
  }
  function compose(v: boolean) {
    composing.set(v);
    if (!v && draft()) {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(flush, 600);
    }
  }
  function add(content?: string) {
    if (!ready() || !flush()) return;
    query.set("");
    message.set("");
    if (content !== undefined) tag.set(null);
    const name = tag();
    const standalone = name && /[#\s]/u.test(name);
    const card = newInspiration(content ?? (name && !standalone ? "#" + name + " " : ""));
    if (name && standalone) card.tag = name;
    focus.set(card);
    edit(() => b().cards.push(card));
  }
  function askRemove(card: Card) {
    if (flush() && canEdit(card)) deleting.set({ card, before: card.content });
  }
  function remove() {
    const entry = deleting();
    deleting.set(null);
    if (!entry || !flush()) return;
    if (!canEdit(entry.card) || entry.before !== entry.card.content) {
      message.set("灵感已变更，请重新确认");
      return;
    }
    cards.selected.set(entry.card);
    cards.toggle();
    if (tag() !== null && !allTags().includes(tag()!)) tag.set(null);
    message.set("灵感已删除，可在废稿中恢复");
  }
  function request() {
    const owner = b(),
      library = data();
    const sources = new Set<string>();
    const allowed = recent()
      .filter((c) => {
        if (library.inspirations.includes(c)) return mayReferenceShared(c);
        const book = library.books.find((o) => o.cards.includes(c));
        return !!book && provenance.allowed(book, c);
      })
      .slice(0, 8);
    for (const c of allowed) sources.add(cards.source(c)!);
    const tags = [
      ...new Set(allowed.map((c) => tagOf(c.content)).filter(Boolean)),
    ];
    const excerpts = allowed
      .map((c) =>
        withoutTag(c.content)
          .slice(0, 60)
          .replace(/[\ud800-\udbff]$/, ""),
      )
      .filter(Boolean);
    const system = resolvePrompt(library.promptEdits, "inspiration", "system");
    const task = resolvePrompt(library.promptEdits, "inspiration", "task");
    const user = [
      tags.length ? "【最近的灵感标签】" + tags.join("、") : "",
      excerpts.length ? "【最近记下的灵感】\n" + excerpts.join("\n") : "",
      "【任务】" + task.text,
    ]
      .filter(Boolean)
      .join("\n");
    return {
      owner,
      model: model(),
      shared: allowed.filter(c => library.inspirations.includes(c)),
      sources: [...sources].join("、"),
      target: bookLabel(library, owner),
      prompt: system.text + "\n" + user,
      messages: promptMessages(system, user, task),
    };
  }
  const preview = signal<ReturnType<typeof request> | null>(null);
  function prepare() {
    if (busy() || !flush()) return;
    if (!model().trim()) {
      message.set("请先配置写作模型");
      return;
    }
    message.set("");
    preview.set(request());
  }
  let controller: AbortController | undefined;
  function cancel() {
    controller?.abort();
    controller = undefined;
    preview.set(null);
    busy.set(false);
  }
  function fresh(r: ReturnType<typeof request>) {
    if (!ready() || b() !== r.owner || preview() !== r) return false;
    const now = request();
    return (
      now.shared.length === r.shared.length &&
      now.shared.every((card, i) => card === r.shared[i]) &&
      now.model === r.model &&
      now.sources === r.sources &&
      now.target === r.target &&
      now.messages?.system === r.messages?.system &&
      now.prompt === r.prompt
    );
  }
  effect(() => {
    const p = preview();
    if (p && p.shared.some(c => !data().inspirations.includes(c) || !mayReferenceShared(c)))
      cancel();
  });
  async function generate() {
    const r = preview();
    if (!r || busy() || !flush()) return;
    if (!fresh(r)) {
      cancel();
      message.set("作品、模型或灵感已变化，请重新预览");
      return;
    }
    const task = new AbortController();
    controller = task;
    busy.set(true);
    try {
      const result = await run(
        r.model,
        r.messages?.user ?? r.prompt,
        "自定义",
        {
          ...(r.messages
            ? { system: r.messages.system, workflowScene: "灵感生成" }
            : {}),
          signal: task.signal,
          recordBook: r.owner,
        },
      );
      if (task.signal.aborted) return;
      if (!fresh(r) || draft()) {
        message.set("作品、模型或灵感已变化，已保留当前内容");
        return;
      }
      const text = result.output.trim();
      if (!text) {
        message.set("AI 暂无灵感返回");
        return;
      }
      add("#AI灵感 " + text);
      message.set("已生成一条 AI 灵感");
    } catch {
      if (!task.signal.aborted) message.set("生成已取消或失败，原灵感未改动");
    } finally {
      if (controller === task) cancel();
    }
  }
  function leave() {
    cancel();
    deleting.set(null);
    focus.set(null);
    expanded.set([]);
    if (!composing()) flush();
    composing.set(false);
    query.set("");
    tag.set(null);
    if (!draft()) message.set("");
  }
  let owner: ReturnType<typeof b> | undefined;
  effect(() => {
    if (b() === owner) return;
    owner = b();
    forget();
    leave();
  });
  return {
    canEdit,
    rows,
    expanded,
    toggle,
    value,
    displayTime,
    query,
    tag,
    allTags,
    message,
    focus,
    draft,
    forget,
    change,
    compose,
    composing,
    flush,
    add,
    askRemove,
    remove,
    deleting,
    source: cards.source,
    preview,
    prepare,
    cancel,
    busy,
    generate,
    leave,
  };
}
