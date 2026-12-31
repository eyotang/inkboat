import { signal } from "nsh";
import { createBookForm } from "./bookForm";
import { identify } from "../core/identity";
import type { Library } from "../core/library";
import type { Services } from "./ports";
import {
  bringBack,
  recycle,
  localCover,
  groupName,
  groupNames,
  manageGroup,
  deleteGroup,
} from "../core/catalog";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
export function createCatalog(
  session: Session,
  disk: Desktop,
  services: Pick<Services, "cover" | "runLocal">,
) {
  const { data, b, edit, ready } = session;
  const form = createBookForm(session, disk, services);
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
    if (session.untouched()) return;
    if (target() !== owner) {
      target.set(owner);
      return;
    }
    if (!session.canChangeBook()) return;
    edit(() => recycle(data(), owner));
    target.set(null);
    message.set("已移入回收站");
    filter.set("");
  }
  function restore(i: number) {
    if (!session.canChangeBook()) return;
    edit(() => bringBack(data(), i));
    target.set(null);
    message.set("已恢复作品");
    filter.set("");
  }
  function sharedArchive(entry: Library["trash"][number]) {
    const archive = entry.book.archive;
    if (!archive) return false;
    // ZIP and SQLite round trips require every book from the original import,
    // including any siblings currently waiting to be restored.
    const sibling = (item: Library["books"][number]) =>
      item !== entry.book &&
      item.archive?.source === archive.source &&
      item.archive?.batch === archive.batch;
    return (
      data().books.some(sibling) ||
      data().trash.some((row) => sibling(row.book))
    );
  }
  function purgeBook(entry: Library["trash"][number]) {
    // The confirmation belongs to this deletion, even if the same book has
    // since been restored and moved to the bin a second time.
    const i = data().trash.indexOf(entry);
    if (
      !ready() ||
      i < 0 ||
      data().books.includes(entry.book) ||
      sharedArchive(entry)
    )
      return false;
    edit(() => {
      data().groupNames = groupNames(data());
      data().trash.splice(i, 1);
      // Dropping a trash entry leaves books.length unchanged. Reconcile
      // workflow and Agent result links here, before the next autosave.
      identify(data());
    });
    return true;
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
  function renameGroup(old: string, value: string) {
    let success = false;
    if (
      !value.trim() ||
      value.trim().length > 40 ||
      groups().includes(value.trim())
    )
      return false;
    edit(() => {
      success = manageGroup(data(), old, value);
    });
    if (success && old && filter() === old) filter.set(value.trim());
    return success;
  }
  function dropGroup(title: string) {
    edit(() => {
      deleteGroup(data(), title);
    });
    if (filter() === title) filter.set("");
  }
  function moveGroup(item: ReturnType<typeof b>, name: string) {
    if (!data().books.includes(item) || (name && !groups().includes(name)))
      return;
    edit(() => {
      data().groupNames = groups();
      item.groupOverride = name;
    });
  }
  function recycleBook(item: ReturnType<typeof b>) {
    if (!data().books.includes(item) || session.untouched()) return;
    if (item === b() && !session.canChangeBook()) return;
    edit(() => {
      recycle(data(), item);
    });
    target.set(null);
  }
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
    form,
    startBook: form.start,
    cancelBook: form.cancel,
    renameGroup,
    dropGroup,
    moveGroup,
    recycleBook,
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
    sharedArchive,
    purgeBook,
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
