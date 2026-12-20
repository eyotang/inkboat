import { signal } from "nsh";
import {
  bringBack,
  recycle,
  localCover,
  groupName,
  groupNames,
  manageGroup,
} from "../core/catalog";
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
  function reset(opened: boolean) {
    open.set(opened);
    filter.set("");
    target.set(null);
    message.set("");
    group.set("");
  }
  function changeGroup(value: string) {
    edit(() => {
      data().groupNames = groupNames(data());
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
  const groups = () => groupNames(data());
  function manage(rename: boolean) {
    if (rename && !filter()) return;
    if (!group().trim() || groups().includes(group().trim())) {
      message.set("请输入未使用的组名");
      return;
    }
    edit(() => {
      if (manageGroup(data(), rename ? filter() : "", group())) {
        filter.set(group().trim());
        group.set("");
        message.set(rename ? "分组已改名" : "已创建空分组");
      }
    });
  }
  return {
    open,
    filter,
    group,
    message,
    target,
    toggle: () => reset(!open()),
    showManagement: () => reset(true),
    changeGroup,
    remove,
    restore,
    chooseCover,
    groups,
    manage,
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
