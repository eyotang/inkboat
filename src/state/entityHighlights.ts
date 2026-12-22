import { computed, signal, cleanup, effect, untracked } from "nsh";
import {
  entityIndex,
  describeEntity,
  type EntityGroup,
} from "../core/entityHighlights";
import type { Session } from "./session";
type Box = { left: number; top: number; right: number; bottom: number };
export function createEntityHighlights(session: Session) {
  const { b, c, data, edit, ready, failed, provenance } = session;
  const enabled = computed(() => data().preferences.entityHighlightEnabled);
  const dismissed = () => b().dismissedHighlights ?? [];
  let previous: ReturnType<typeof b>["cards"] = [],
    cached = "";
  const index = computed<ReturnType<typeof entityIndex>>((last) => {
    const owner = b();
    const cards =
      ready() && enabled()
        ? owner.cards.filter(
            (card) =>
              !card.removed &&
              (card.kind === "设定" || card.kind === "角色") &&
              provenance.allowed(owner, card),
          )
        : [];
    const signature = JSON.stringify([
      dismissed(),
      cards.map((item) => [
        item.kind,
        item.title,
        item.character?.aliases,
        item.node,
        item.materialId,
      ]),
    ]);
    if (
      last &&
      cached === signature &&
      previous.length === cards.length &&
      cards.every((card, i) => card === previous[i])
    )
      return last;
    previous = cards;
    cached = signature;
    return entityIndex(cards, dismissed());
  });

  const hover = signal<{ group: EntityGroup; box: Box } | null>(null);
  let timer: number | undefined;
  const keep = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const hide = () => {
    keep();
    hover.set(null);
  };
  const leave = () => {
    if (timer === undefined && hover()) timer = setTimeout(hide, 120);
  };
  function show(group: EntityGroup, box: Box) {
    if (index().groups.get(group.name) !== group) return;
    keep();
    const old = hover();
    if (
      old?.group !== group ||
      old.box.top !== box.top ||
      old.box.left !== box.left
    )
      hover.set({ group, box });
  }
  const items = computed(() => {
    data();
    return hover()?.group.cards.map(describeEntity) ?? [];
  });
  const chapter = computed(c);
  effect(() => {
    chapter();
    index();
    untracked(hide);
  });
  cleanup(keep);
  const notice = signal("");
  let expiry: number | undefined;
  function notify(message: string) {
    clearTimeout(expiry);
    notice.set(message);
    expiry = setTimeout(() => notice.set(""), 2500);
  }
  cleanup(() => clearTimeout(expiry));
  function dismiss() {
    const shown = hover()?.group;
    if (
      !ready() ||
      failed() ||
      !shown ||
      index().groups.get(shown.name) !== shown
    )
      return;
    hide();
    edit(() => (b().dismissedHighlights = [...dismissed(), shown.name]));
    notify("已取消当前作品中的该名称高亮，可在编辑器“偏好”中恢复");
  }
  function restore(name?: string) {
    if (ready() && !failed()) {
      edit(
        () =>
          (b().dismissedHighlights = name
            ? dismissed().filter((n) => n !== name)
            : []),
      );
      notify(
        name
          ? "已恢复“" + name + "”的自动高亮"
          : "已恢复当前作品的全部自动高亮",
      );
    }
  }
  function toggle() {
    if (ready() && !failed())
      edit(() => (data().preferences.entityHighlightEnabled = !enabled()));
  }
  return {
    index,
    notice,
    enabled,
    dismissed,
    toggle,
    hover,
    items,
    keep,
    leave,
    hide,
    show,
    dismiss,
    restore,
  };
}
