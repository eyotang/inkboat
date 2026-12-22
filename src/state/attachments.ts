import { linkedProject, publishAttachment } from "./attachmentPublication";
import { signal, effect, type Signal } from "nsh";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import { attachmentStore } from "../persistence/piAttachments";
import { documentText } from "../exchange/documents";
import { decodeBookBytes } from "../exchange/bookTransfer";
import { parseAttachment } from "../core/attachmentChapters";
import {
  attachmentHint,
  attachmentLimit,
  validFilename,
  type AttachmentRecord,
  type AttachmentScope,
  type AttachmentView,
  type HeadingStyle,
} from "../core/attachments";
import { readAttachment, validateReparse } from "../core/readBreakdown";

type Book = ReturnType<Session["b"]>;
type Parsed = ReturnType<typeof parseAttachment>;
type Args = Record<string, unknown>;
type Entry = {
  scope: AttachmentScope;
  store: ReturnType<typeof attachmentStore>;
  files: AttachmentRecord[];
  parsed: Map<AttachmentRecord, Parsed>;
  loading?: Promise<void>;
  failure?: string;
  chosen?: string;
};
type Target = { owner: Book; thread: string };
type Preview = Target & { row: AttachmentRecord; parsed: Parsed };
export type ReparseReview = {
  id: string;
  before: AttachmentView;
  after: AttachmentView;
  sample: string[];
};
type Revision = Target & {
  entry: Entry;
  prior: AttachmentRecord;
  row: AttachmentRecord;
  parsed: Parsed;
};
const changed = () => Error("附件或会话已变化，请重新读取");
const blocked = "附件未能载入，请检查文件和当前会话的归属。";
const message = (error: unknown) =>
  error instanceof Error ? error.message : "无法处理附件，请重试";
const same = (a: AttachmentScope, b: AttachmentScope) =>
  a.key === b.key &&
  a.binding === b.binding &&
  a.bookId === b.bookId &&
  a.thread === b.thread;

export function createAttachments(
  session: Session,
  disk: Desktop,
  threadId: () => string,
  busy: () => boolean,
  cancel: () => void,
  thread?: Signal<string>,
) {
  const fresh = new WeakSet<AttachmentRecord>();
  const publishing = signal("");
  const stores = new WeakMap<Book, Map<string, Entry>>();
  const revisions = new WeakMap<ReparseReview, Revision>();
  const version = signal(0),
    locked = signal(false);
  const preview = signal<Preview | null>(null);
  const feedback = signal<(Target & { text: string }) | null>(null);
  const current = (): Target => ({ owner: session.b(), thread: threadId() });
  const selected = (target?: Target | null) =>
    !!target && target.owner === session.b() && target.thread === threadId();
  const pending = () => (selected(preview()) ? preview()!.parsed : null);
  const touch = () => version.set(version() + 1);
  function scope(
    owner: Book,
    id: string,
    removed = false,
  ): AttachmentScope | undefined {
    const matches = owner.attachmentScopes?.filter((x) => x.thread === id);
    if (
      !session.ready() ||
      !session.data().books.includes(owner) ||
      !owner.resourceScopeId ||
      matches?.length !== 1 ||
      (!removed &&
        owner.runs.some((r) => r.turn?.thread === id && r.turn.removed))
    )
      return;
    return {
      bookId: owner.localBookId,
      binding: owner.resourceScopeId,
      key: matches[0].key,
      thread: id,
    };
  }
  function lookup(owner: Book, id: string) {
    version();
    const key = scope(owner, id);
    const entry = stores.get(owner)?.get(id);
    return key && entry && same(key, entry.scope) ? entry : undefined;
  }
  function load(
    owner: Book,
    id: string,
    removed = false,
    retry = false,
  ): Entry {
    const key = scope(owner, id, removed);
    if (!key) throw changed();
    const map = stores.get(owner) ?? new Map<string, Entry>();
    stores.set(owner, map);
    const prev = map.get(id);
    if (prev && same(key, prev.scope) && (!retry || prev.loading)) return prev;
    const entry: Entry = {
      scope: key,
      files: [],
      parsed: new Map(),
      store: attachmentStore(disk, key),
    };
    map.set(id, entry);
    entry.loading = entry.store
      .load()
      .then((rows) => {
        // Reject damaged chapter sources before any view renders a partial
        // catalog. Do not leave failed entries available through the resolver.
        for (const row of rows) parse(entry, row);
        entry.files = rows;
      })
      .catch(() => {
        entry.parsed.clear();
        entry.failure = blocked;
      })
      .finally(() => {
        entry.loading = undefined;
        touch();
      });
    return entry;
  }
  effect(() => {
    if (!session.ready()) return;
    const owner = session.b(),
      keys = owner.attachmentScopes?.map((s) => s.thread) ?? [];
    // Defer until studio has constructed the thread selector and its jobs.
    if (keys.length)
      void Promise.resolve().then(() => {
        for (const id of keys) if (scope(owner, id)) load(owner, id);
      });
  });
  effect(() => {
    const pending = preview();
    if (pending && !selected(pending)) preview.set(null);
  });
  function get(owner: Book, id: string, file: string) {
    const entry = lookup(owner, id);
    if (!entry || entry.failure || entry.loading)
      throw Error("本会话附件尚未载入或已被移除");
    const row = entry.files.find((x) => x.id === file);
    if (!row) throw Error("找不到本会话的参考书附件");
    return { entry, row };
  }
  function parse(entry: Entry, row: AttachmentRecord) {
    if (!entry.parsed.has(row)) entry.parsed.set(row, parseAttachment(row));
    return entry.parsed.get(row)!;
  }
  function resolve(owner: Book, id: string, file: string) {
    const { entry, row } = get(owner, id, file);
    return parse(entry, row).book;
  }
  function revision(owner: Book, id: string, file: string) {
    return get(owner, id, file).row.revision;
  }
  const active = () => lookup(session.b(), threadId());
  const book = (file: string) => resolve(session.b(), threadId(), file);
  function view(file: string) {
    const { entry, row } = get(session.b(), threadId(), file);
    return parse(entry, row).view;
  }
  function list() {
    const entry = active();
    return !entry || entry.failure
      ? []
      : entry.files.map((row) => parse(entry, row).view);
  }
  function hint() {
    const id = active()?.chosen;
    return id ? attachmentHint(view(id)) : "";
  }
  function read(args: Args) {
    if (typeof args.attachmentId !== "string") throw changed();
    return readAttachment(
      book(args.attachmentId),
      view(args.attachmentId),
      args,
    );
  }
  function writable() {
    return session.ready() && !session.failed() && !busy() && !locked();
  }
  function select(id?: string) {
    const entry = active();
    if (!entry || !writable() || (id && !entry.files.some((x) => x.id === id)))
      return;
    cancel();
    entry.chosen = id;
    touch();
  }
  async function pick() {
    if (!writable() || pending()) return;
    const target = current();
    locked.set(true);
    feedback.set(null);
    cancel();
    try {
      const picked = await disk.pick();
      if (!picked?.file || !selected(target)) return;
      const { file, name } = picked;
      if (!validFilename(name))
        throw Error("请选取 TXT、Markdown、DOCX 或 EPUB 文件");
      if ((file.size ?? 0) > attachmentLimit) throw Error("附件不能超过 60 MB");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!bytes.length || bytes.length > attachmentLimit)
        throw Error("请选择非空且不超过 60 MB 的文件");
      const text = /\.(txt|md|markdown)$/i.test(name)
        ? decodeBookBytes(bytes, true)
        : documentText(name, bytes, attachmentLimit);
      const row: AttachmentRecord = {
        id: crypto.randomUUID(),
        filename: name,
        text,
        headingStyle: "auto",
        revision: 1,
      };
      if (selected(target) && !busy())
        preview.set({ ...target, row, parsed: parseAttachment(row) });
    } catch (error) {
      if (selected(target))
        feedback.set({
          ...target,
          text:
            error instanceof Error && /^(请选|附件|未找到)/.test(error.message)
              ? error.message
              : "请检查文档格式及文件编码",
        });
    } finally {
      locked.set(false);
    }
  }
  function style(value: HeadingStyle) {
    const p = preview();
    if (!p || !selected(p) || !writable()) return;
    try {
      const row = { ...p.row, headingStyle: value };
      preview.set({ ...p, row, parsed: parseAttachment(row) });
      feedback.set(null);
    } catch (error) {
      feedback.set({ ...current(), text: message(error) });
    }
  }
  async function register() {
    const p = preview();
    if (!p || !selected(p) || !writable()) return false;
    const { owner, thread: id } = p;
    const valid = () =>
      preview() === p &&
      selected(p) &&
      !busy() &&
      session.ready() &&
      !session.failed();
    locked.set(true);
    feedback.set(null);
    cancel();
    try {
      if (!scope(owner, id)) {
        if (
          owner.attachmentScopes?.some((x) => x.thread === id) ||
          owner.runs.some((r) => r.turn?.thread === id && r.turn.removed)
        )
          throw changed();
        thread?.set(id);
        session.edit(() => {
          owner.resourceScopeId ??= crypto.randomUUID();
          (owner.attachmentScopes ??= []).push({
            thread: id,
            key: crypto.randomUUID(),
          });
        });
      }
      const saved = await session.repo.drain();
      if (
        saved.primary !== "saved" ||
        saved.copy === "failed" ||
        saved.revision !== session.repo.current() ||
        !valid()
      )
        throw Error("会话未保存，附件暂未登记");
      const entry = load(owner, id);
      await entry.loading;
      if (!valid() || entry.failure || lookup(owner, id) !== entry)
        throw changed();
      const files = [...entry.files, p.row];
      await entry.store.save(
        files,
        () => valid() && lookup(owner, id) === entry,
      );
      entry.files = files;
      entry.parsed.set(p.row, p.parsed);
      entry.chosen = p.row.id;
      fresh.add(p.row);
      preview.set(null);
      touch();
      return selected(p);
    } catch {
      feedback.set({
        ...current(),
        owner,
        thread: id,
        text: "附件登记未完成，请重新核对会话与保存状态",
      });
      return false;
    } finally {
      locked.set(false);
    }
  }
  async function remove(file: string) {
    if (!writable()) return false;
    const target = current();
    locked.set(true);
    feedback.set(null);
    cancel();
    try {
      const { entry, row } = get(target.owner, target.thread, file);
      const files = entry.files.filter((r) => r !== row);
      await entry.store.save(
        files,
        () => selected(target) && active() === entry && !busy(),
      );
      entry.files = files;
      entry.parsed.delete(row);
      if (entry.chosen === file) entry.chosen = undefined;
      touch();
      if (!files.length && selected(target) && !session.failed()) {
        session.edit(() => {
          target.owner.attachmentScopes = target.owner.attachmentScopes?.filter(
            (s) => s.key !== entry.scope.key,
          );
        });
        stores.get(target.owner)?.delete(target.thread);
      }
      return true;
    } catch {
      feedback.set({ ...target, text: "删除未完成，请重新载入会话附件" });
      return false;
    } finally {
      locked.set(false);
    }
  }
  async function purge(owner: Book, id: string) {
    if (!owner.attachmentScopes?.some((s) => s.thread === id)) return;
    if (locked()) throw changed();
    locked.set(true);
    try {
      const entry = load(owner, id, true);
      await entry.loading;
      const valid = () => {
        const key = scope(owner, id, true);
        return (
          !!key &&
          same(key, entry.scope) &&
          owner.runs.some((r) => r.turn?.thread === id && r.turn.removed)
        );
      };
      if (!valid() || entry.failure) throw changed();
      await entry.store.save([], valid);
      stores.get(owner)?.delete(id);
      touch();
      // The primary book transaction may still fail or another attachment
      // may have changed. The store checks the exact post-delete snapshot
      // before restoring, so concurrent updates are never overwritten.
      return async () => {
        await entry.store.save(entry.files, valid);
        entry.chosen = undefined;
        stores.get(owner)?.set(id, entry);
        touch();
      };
    } finally {
      locked.set(false);
    }
  }
  function prepare(args: Args): ReparseReview {
    const { attachmentId: id, headingStyle } = validateReparse(args);
    const target = current();
    const { entry, row: prior } = get(target.owner, target.thread, id);
    const row = { ...prior, headingStyle, revision: prior.revision + 1 };
    const parsed = parseAttachment(row);
    const review = {
      id,
      before: view(id),
      after: parsed.view,
      sample: parsed.book.chapters.slice(0, 6).map((c) => c.title),
    };
    revisions.set(review, { ...target, entry, prior, row, parsed });
    return review;
  }
  async function apply(
    review: ReparseReview,
    verify: () => boolean,
    advanced?: (from: number, to: number) => void,
  ) {
    const state = revisions.get(review);
    if (!state || locked()) throw changed();
    revisions.delete(review);
    const { entry, prior, row, parsed } = state;
    const republish = saved(prior.id, prior.revision);
    const valid = () =>
      selected(state) &&
      session.ready() &&
      !session.failed() &&
      entry === active() &&
      entry.files.includes(prior) &&
      verify();
    if (!valid()) throw changed();
    locked.set(true);
    try {
      const files = entry.files.map((r) => (r === prior ? row : r));
      await entry.store.save(files, valid);
      entry.files = files;
      entry.parsed.delete(prior);
      entry.parsed.set(row, parsed);
      if (fresh.has(prior)) fresh.add(row);
      touch();
      if (republish) {
        const from = session.repo.current();
        publishing.set(row.id);
        try {
          const to = await publishAttachment(
            session,
            targetFor(state.owner, state.thread, row.id),
            () =>
              selected(state) &&
              entry === active() &&
              entry.files.includes(row),
          );
          advanced?.(from, to);
        } catch {
          const text = "附件目录已更新，工作台尚未同步，请重新保存";
          feedback.set({ ...current(), text });
          throw Error(text);
        } finally {
          publishing.set("");
        }
      }
      return readAttachment(parsed.book, parsed.view, { attachmentId: row.id });
    } finally {
      locked.set(false);
    }
  }
  function targetFor(owner: Book, id: string, file: string) {
    const { row, entry } = get(owner, id, file);
    return {
      owner,
      thread: id,
      row,
      scope: entry.scope.key,
      source: parse(entry, row).book,
    };
  }
  function published(owner: Book, id: string, file: string, revision: number) {
    const target = targetFor(owner, id, file);
    if (target.row.revision === revision) return linkedProject(session, target);
  }
  function saved(file: string, revision: number) {
    try {
      return !!published(session.b(), threadId(), file, revision);
    } catch {
      return false;
    }
  }
  function pendingPublication() {
    const entry = active(),
      row = entry?.files.find((x) => x.id === entry.chosen);
    return row && fresh.has(row) ? row.id : undefined;
  }
  async function publish(
    file: string,
    revision: number,
    automatic?: () => boolean,
  ) {
    if (locked() || (!automatic && !writable())) throw changed();
    const now = current(),
      target = targetFor(now.owner, now.thread, file);
    if (target.row.revision !== revision) throw changed();
    const valid = () =>
      selected(now) &&
      active()?.files.includes(target.row) === true &&
      (automatic ? automatic() : !busy());
    if (!valid()) throw changed();
    if (!automatic) cancel();
    locked.set(true);
    publishing.set(file);
    feedback.set(null);
    try {
      const stamp = await publishAttachment(session, target, valid);
      fresh.delete(target.row);
      return stamp;
    } catch (error) {
      feedback.set({ ...now, text: message(error) });
      throw error;
    } finally {
      publishing.set("");
      locked.set(false);
    }
  }
  const retry = () => {
    const target = current();
    if (!writable()) return;
    cancel();
    feedback.set(null);
    if (scope(target.owner, target.thread)) {
      load(target.owner, target.thread, false, true);
      touch();
    }
  };
  return {
    publish,
    published,
    saved,
    publishing,
    pendingPublication,
    pick,
    style,
    pending,
    discard: () => {
      if (!locked()) {
        preview.set(null);
        feedback.set(null);
      }
    },
    register,
    remove,
    purge,
    chosen: () => active()?.chosen,
    select,
    retry,
    list,
    book,
    view,
    resolve,
    resolveAttachment: resolve,
    revision,
    hint,
    read,
    prepare,
    apply,
    locked,
    loading: () => !!active()?.loading,
    error: () =>
      active()?.failure || (selected(feedback()) ? feedback()!.text : ""),
  };
}
export type Attachments = ReturnType<typeof createAttachments>;
