import {createProvenance} from "./provenance";
import {createLedger} from "../core/net";
import {identify} from "../core/identity";
import { signal } from "nsh";
import { initial, chapter, book } from "../core/library";
import { createRepository, type Conflict } from "../persistence/repository";
import type { Disk } from "../persistence/ports";
export function createSession(disk: Disk) {
  const ledger=createLedger();
  const data = signal(initial()),
    status = signal("正在读取"),
    ready = signal(false);
  const provenance=createProvenance(disk,data);
  const b = () => data().books[data().index];
  const emptyDrafts = new WeakMap<
    ReturnType<typeof book>,
    ReturnType<typeof chapter>
  >();
  const c = () => {
    const owner = b();
    if (owner.chapters.length) return owner.chapters[owner.index];
    let draft = emptyDrafts.get(owner);
    if (!draft) {
      draft = chapter(1);
      draft.volume = owner.volumeNames?.[0] ?? draft.volume;
      emptyDrafts.set(owner, draft);
    }
    return draft;
  };
  const failed = () => status().includes("失败") || status().includes("禁止");

  const repo = createRepository(disk, (value) => status.set(value));
  const conflict = signal<Conflict | null>(null);
  const resolving = signal(false);
  async function resolve(choice: keyof Conflict) {
    const pair = conflict();
    if (!pair || resolving()) return;
    resolving.set(true);
    try {
      previousPath.set(
        await repo.resolveConflict(pair, choice, (selected) =>
          data.set(selected),
        ),
      );
      await provenance.audit(data());
      conflict.set(null);
      ready.set(true);
    } catch {
      status.set("保留冲突文件失败，已禁止写入。请检查空间及文件内容后重试");
    } finally {
      resolving.set(false);
    }
  }
  const loading = signal(true);
  const previousPath = signal("");
  async function load() {
    try {
      const loaded = await repo.load();
      await provenance.audit(loaded.data);
      data.set(loaded.data);
      previousPath.set(loaded.previousPath);
      conflict.set(loaded.conflict ?? null);
      ready.set(!loaded.conflict);
      status.set(loaded.status);
    } catch {
      status.set("读取失败，已禁止写入");
    } finally {
      loading.set(false);
    }
  }
  function edit(change: () => void) {
    if (!ready()) return;
    const owner = b();
    const draft = owner.chapters.length ? null : c();
    const priorCount=data().books.length;
    change();
    if(owner!==b())ledger.reset();
    if (
      draft &&
      !owner.chapters.length &&
      (draft.body ||
        draft.title !== "第1章" ||
        draft.volume !== (owner.volumeNames?.[0] ?? "第一卷"))
    ) {
      owner.chapters.push(draft);
      emptyDrafts.delete(owner);
    }
    if(data().books.length!==priorCount)identify(data());
    data.set({ ...data() });

    repo.save(JSON.stringify(data()));
  }
  return {
    ledger,provenance,
    loading,
    conflict,
    resolve,
    resolving,
    data,
    b,
    c,
    ready,
    failed,
    status,
    edit,
    repo,
    load,
    previousPath,
    hasFiles: !!disk.dataDir,
  };
}
export type Session = ReturnType<typeof createSession>;
