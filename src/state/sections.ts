import { signal } from "nsh";
import {
  checkSection,
  recycleSection,
  renameSection,
  restoreName,
  restoreSection,
  sectionAt,
  sectionTitle,
  type Section,
} from "../core/sections";
import type { Session } from "./session";

export function createSections(
  session: Session,
  composing: () => boolean,
  reveal: (name: string) => void,
) {
  const { b, edit, ready, failed, repo } = session;
  const view = signal<"manage" | "delete" | "trash" | "">("");
  const name = signal(""),
    error = signal("");
  const selected = signal<Section | null>(null),
    last = signal<Section | null>(null);
  let owner = b(),
    revision = 0;

  function close() {
    view.set("");
    error.set("");
    selected.set(null);
  }
  function open(kind: Section["kind"], index: number) {
    if (session.access.structureLocked()) return;
    const item = sectionAt(b(), kind, index);
    if (!item) return;
    owner = b();
    revision = repo.current();
    selected.set(item);
    name.set(sectionTitle(item));
    error.set("");
    view.set("manage");
  }
  function recoverable() {
    const item = last();
    return item && b().sectionTrash?.[0] === item ? item : null;
  }
  function trash() {
    close();
    view.set("trash");
  }
  function available() {
    if (!ready() || failed()) error.set("请先重试保存，再操作目录");
    else if (composing()) error.set("请先完成输入法组词");
    else if (session.access.structureLocked())
      error.set("请先暂停生成，再修改目录");
    else return true;
    return false;
  }
  function submit() {
    const item = selected();
    if (!item || !available()) return;
    if (owner !== b() || revision !== repo.current()) {
      error.set("目录已变化，请重新选择");
      return;
    }
    const removing = view() === "delete";
    const reason = checkSection(owner, item, removing ? undefined : name());
    if (reason) {
      error.set(reason);
      return;
    }
    try {
      edit(() => {
        if (removing) recycleSection(owner, item);
        else renameSection(owner, item, name());
      });
    } catch {
      error.set("目录更新失败，请检查原卷信息");
      return;
    }
    if (removing) last.set(item);
    close();
    if (!removing) reveal(item.kind === "volume" ? name().trim() : item.volume);
  }
  function restore(item: Section | null) {
    if (!item || !b().sectionTrash?.includes(item)) return;
    if (!available()) {
      view.set("trash");
      return;
    }
    const volume = restoreName(b(), item);
    edit(() => restoreSection(b(), item));
    close();
    reveal(volume);
  }
  return {
    view,
    name,
    error,
    selected,
    recoverable,
    open,
    trash,
    close,
    submit,
    restore,
  };
}
export type SectionActions = ReturnType<typeof createSections>;
