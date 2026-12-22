import { compareEvents } from "../core/dates";
import { signal } from "nsh";
import { candidates, connect, linked } from "../core/relations";
import type { Card } from "../core/cards";
import type { Services } from "./ports";
import type { Session } from "./session";
import type { createCards } from "./cards";
import {createStories} from "./stories";
export function createRelations(
  session: Session,
  m: ReturnType<typeof createCards>,
  run: Services["runLocal"],
  model: () => string,
) {
  const {edit,b,repo}=session;
  const stories=createStories(session,m,run,model);
  const label = signal("");
  const owner = signal<Card | null>(null);
  const title = () =>
    m.kind() === "角色"
      ? "角色关系画布"
      : m.kind() === "大纲"
        ? "故事线导图"
        : m.kind() === "时间线"
          ? "时间线关系图"
          : "";
  const byDate = signal(false);
  const chronological = () => m.kind() === "时间线" && byDate();
  const nodes = () => {
    const list = b().cards.filter((x) => x.kind === m.kind() && !x.removed);
    return chronological() ? list.sort(compareEvents) : list;
  };
  const payload = (i: number) =>
    ["node", m.kind(), repo.current(), i].join("/");
  function swap(target: Card, token: unknown) {
    if (chronological() || typeof token !== "string") return;
    const index = Number(token.split("/")[3]),
      from = nodes()[index];
    if (
      token !== payload(index) ||
      !from ||
      from === target ||
      !nodes().includes(from) ||
      !nodes().includes(target)
    )
      return;
    edit(() => {
      const rows = b().cards,
        i = rows.indexOf(from),
        j = rows.indexOf(target);
      rows[i] = target;
      rows[j] = from;
    });
  }
  return {
    stories,
    byDate,
    chronological,
    title,
    nodes,
    label,
    linked,
    swap,
    payload,
    active: () => owner() === m.active() && !!owner(),
    toggle: () => {
      owner.set(owner() === m.active() ? null : (m.active() ?? null));
      label.set("");
    },
    targets: () => (m.active() ? candidates(b().cards, m.active()!) : []),
    link: (target: Card) => {
      const card = m.active();
      if (!card || card.removed || !nodes().includes(target)) return;
      edit(() => {
        const edge = linked(card, target);
        if (edge) card.links = card.links?.filter((x) => x !== edge);
        else connect(b().cards, card, target, label());
      });
      label.set("");
    },
  };
}
