import { signal, computed } from "nsh";
import type { Session } from "./session";
import { describe } from "../core/character";
import { cardLabels, type Card } from "../core/cards";
export const fields = ["记忆", "故事状态", "技能指令"] as const;
type Key = (typeof fields)[number];
export function createContext(
  { b, edit, ready,provenance }: Session,
  invalidate: () => void,
) {
  const file = signal<{ name: string; content: string } | null>(null);
  const open = signal(false),
    selected = signal<Key[]>([]),
    resources = signal<Card[]>([]);
  const cards = () =>
    b().cards.filter(
      (x) => !x.removed && provenance.allowed(b(),x) && (x.content.trim() || describe(x.character)),
    );
  const query = signal("");
  const labels = computed<Map<Card, string>>(() => cardLabels(cards()));
  const visible = () => {
    const term = query().trim().toLowerCase();
    return cards().filter(
      (c) =>
        resources().includes(c) ||
        !term ||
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
    if (!cards().includes(c)) return;
    resources.set(
      resources().includes(c)
        ? resources().filter((x) => x !== c)
        : [...resources(), c],
    );
    invalidate();
  }
  function attach(text: string) {
    const input: Record<string, unknown> = {};
    if (file()) input.文件 = file();
    for (const k of selected()) if (value(k).trim()) input[k] = value(k);
    const refs = cards()
      .filter((c) => resources().includes(c))
      .map((c) => ({
        类别: c.kind,
        标题: c.title,
        内容: [c.content, describe(c.character)].filter(Boolean).join("\n"),
      }));
    if (refs.length) input.写作资源 = refs;
    return Object.keys(input).length
      ? JSON.stringify({ ...JSON.parse(text), 本轮参考: input })
      : text;
  }
  function consume() {
    const prior = {
      query: query(),
      keys: selected(),
      cards: resources(),
      file: file(),
      open: open(),
    };
    reset();
    return () => {
      query.set(prior.query);
      selected.set(prior.keys);
      resources.set(prior.cards);
      file.set(prior.file);
      open.set(prior.open);
    };
  }
  function reset() {
    query.set("");
    file.set(null);
    selected.set([]);
    resources.set([]);
    open.set(false);
  }
  return {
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
