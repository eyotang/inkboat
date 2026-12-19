import { signal } from "nsh";
import { bringBack, recycle, localCover, groupName } from "../core/catalog";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
export function createCatalog(
  { data, b, edit, ready }: Session,
  disk: Desktop,
) {
  const open = signal(false),
    filter = signal(""),
    group = signal(""),
    message = signal("");
  const target = signal<ReturnType<typeof b> | null>(null);
  function toggle() {
    open.set(!open());
    filter.set("");
    target.set(null);
    message.set("");
    group.set("");
  }
  function changeGroup(value: string) {
    edit(() => {
      b().groupOverride = value.trim();
    });
    filter.set("");
    group.set("");
    message.set("分组已更新");
  }
  function remove() {
    const owner = b();
    if (data().books.length === 1) {
      message.set("请先新建另一部作品，再移入回收站");
      return;
    }
    if (target() !== owner) {
      target.set(owner);
      return;
    }
    edit(() => recycle(data(), owner));
    target.set(null);
    message.set("已移入回收站");
    filter.set("");
  }
  function restore(i: number) {
    edit(() => bringBack(data(), i));
    target.set(null);
    message.set("已恢复作品");
    filter.set("");
  }
  let picking = false;
  async function chooseCover() {
    if (!ready() || picking) return;
    const owner = b();
    picking = true;
    try {
      const selected = await disk.pick();
      if (!selected?.file) return;
      const url = localCover(new Uint8Array(await selected.file.arrayBuffer()));
      if (!ready() || owner !== b()) return;
      edit(() => {
        owner.coverOverride = url;
      });
      message.set("已设置封面");
    } catch {
      message.set("请选择不超过 2 MB 的 PNG 或 JPEG 图片");
    } finally {
      picking = false;
    }
  }
  const groups = () => [
    ...new Set(data().books.map(groupName).filter(Boolean)),
  ];
  return {
    open,
    filter,
    group,
    message,
    target,
    toggle,
    changeGroup,
    remove,
    restore,
    chooseCover,
    groups,
    clearCover: () => {
      edit(() => {
        b().coverOverride = "";
      });
      message.set("已移除封面");
    },
    others: () =>
      data()
        .books.map((item, i) => ({ item, i }))
        .filter(
          (x) =>
            x.i !== data().index &&
            (!filter() || groupName(x.item) === filter()),
        ),
  };
}
