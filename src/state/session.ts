import { createProvenance } from "./provenance";
import { createLedger } from "../core/net";
import { identify } from "../core/identity";
import { signal } from "nsh";
import { initial, chapter, book, emptyShelf } from "../core/library";
import { createRepository, type Conflict } from "../persistence/repository";
import type { Disk } from "../persistence/ports";
import type { PromptEdits } from "../core/prompts/catalog";
import type { PromptFileDef } from "../core/prompts/types";

type PromptWorkspace = {
  prepare(edits: PromptEdits): Promise<boolean>;
  loaded(): Promise<void>;
  write(file: PromptFileDef): Promise<void>;
};
type Owner = ReturnType<typeof book>;
type Draft = ReturnType<typeof chapter>;
type WritingAccess = {
  contentLocked(chapter?: Draft, owner?: Owner): boolean;
  actionLocked(chapter?: Draft, owner?: Owner): boolean;
  structureLocked(owner?: Owner): boolean;
};
export function createSession(disk: Disk, restoreKeys?: () => Promise<void>) {
  // One policy per window. Keep the writer's own commits and conflict
  // detection independent from the author's commands.
  let prompts: PromptWorkspace | undefined;
  let policy: WritingAccess | undefined;
  let bookGuard: (() => boolean) | undefined;
  const access: WritingAccess = {
    contentLocked: (c, b) => policy?.contentLocked(c, b) ?? false,
    actionLocked: (c, b) => policy?.actionLocked(c, b) ?? false,
    structureLocked: (b) => policy?.structureLocked(b) ?? false,
  };
  const ledger = createLedger();
  const data = signal(initial()),
    status = signal("正在读取"),
    ready = signal(false);
  const provenance = createProvenance(disk, data);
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
  const untouched = () => emptyShelf(data());
  const previousPath = signal("");
  async function load() {
    try {
      const loaded = await repo.load();
      await restoreKeys?.();
      await provenance.audit(loaded.data);
      if (loaded.fresh)
        loaded.data.starterId = loaded.data.books[0].localBookId;
      // A library under recovery must never publish or consume external edits.
      const merge =
        !loaded.conflict &&
        !/失败|禁止/.test(loaded.status) &&
        (await prompts?.prepare(loaded.data.promptEdits));
      data.set(loaded.data);
      previousPath.set(loaded.previousPath);
      conflict.set(loaded.conflict ?? null);
      ready.set(!loaded.conflict);
      status.set(loaded.status);
      if (merge) {
        repo.save(loaded.data);
        void prompts?.loaded();
      }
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
    const defaultVolume = owner.volumeNames?.[0] ?? "第一卷";
    const priorCount = data().books.length;
    change();
    if (owner !== b()) ledger.reset();
    if (!draft || owner.chapters.length) emptyDrafts.delete(owner);
    else if (draft.volume === defaultVolume)
      draft.volume = owner.volumeNames?.[0] ?? "第一卷";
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
    if (data().books.length !== priorCount) identify(data());
    if (!untouched()) delete data().starterId;
    data.set({ ...data() });

    const selection = owner !== b() && b().studySource
      ? { current: data, publish: (next: ReturnType<typeof data>) => data.set(next) }
      : undefined;
    repo.save(data(), selection);
  }
  return {
    access,
    bindPromptFiles(workspace: PromptWorkspace) {
      prompts = workspace;
    },
    writePrompt(file: PromptFileDef) {
      void prompts?.write(file);
    },
    // Consult synchronously before mutating selection or replacing the owner.
    // Never defer the mutation: a late audio receipt cannot replay navigation.
    bindBookGuard(check: () => boolean) { bookGuard = check; },
    canChangeBook: () => bookGuard?.() ?? true,
    bindWritingAccess(value: WritingAccess) {
      policy = value;
    },
    ledger,
    provenance,
    untouched,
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
