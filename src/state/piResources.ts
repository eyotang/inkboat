import { computed, signal, effect } from "nsh";
import type { Session } from "./session";
import type { Desktop } from "../persistence/ports";
import type { Card } from "../core/cards";
import { resourceStore } from "../persistence/piResources";
import {
  accessibleResource,
  normalizeResourceInput,
  resourceCard,
  saveMaterial,
  reviseResource,
  parseResourcePacket,
  resourcePacket,
  type WritingResourceRecord,
  type ResourceAction,
} from "../core/piResources";
type Row = WritingResourceRecord;
type Book = ReturnType<Session["b"]>;
const limit = 12 * 1024 * 1024;
export function createPiResources(
  session: Session,
  disk: Desktop | undefined,
  invalidate: () => void,
) {
  const store = disk && resourceStore(disk);
  const rows = signal<Row[]>([]),
    busy = signal(false),
    locked = signal(false);
  const error = signal(""),
    notice = signal(""),
    packet = signal("");
  // A restored library can reuse numeric IDs. Keep unmatched records on
  // disk without displaying, exporting or attaching them to a different book.
  const inScope = (row: Row) =>
    row.current.scope !== "book" ||
    (!!row.binding && session.b().resourceScopeId === row.binding &&
      String(session.b().localBookId) === row.current.bookId);
  const sorted = computed(() =>
    rows().filter(inScope).sort((a,b) => b.current.updatedAt - a.current.updatedAt),
  );
  let previous: Book | undefined, previousId: number | undefined;
  effect(() => {
    if (previous === session.b() && previousId === session.b().localBookId) return;
    previousId = session.b().localBookId;
    previous = session.b();
    packet.set("");
    notice.set("");
    if (!locked()) error.set("");
  });
  const cache = new WeakMap<Row, Card>();
  // Keep search labels out of the card text attached to a prompt.
  const labels = new WeakMap<Card, string[]>();
  function projection(row: Row) {
    if (!cache.has(row)) {
      const card = resourceCard(row.current);
      cache.set(row, card);
      labels.set(card, row.current.tags);
    }
    return cache.get(row)!;
  }
  function allowed(row: Row) {
    return (
      !locked() && rows().includes(row) && accessibleResource(row, session.b())
    );
  }
  const cards = computed(() =>
    locked()
      ? []
      : sorted()
          .filter((row) => accessibleResource(row, session.b()))
          .map(projection),
  );
  function clear() {
    error.set("");
    notice.set("");
    packet.set("");
  }
  async function load() {
    if (!store || busy()) return;
    busy.set(true);
    clear();
    try {
      const items = await store.load();
      const replace = locked();
      rows.set(items);
      locked.set(false);
      if (replace) invalidate();
    } catch {
      locked.set(true);
      error.set("写作资源读取失败，未覆盖原记录");
    } finally {
      busy.set(false);
    }
  }
  void Promise.resolve().then(load);
  const writable = () =>
    !!store && session.ready() && !session.failed() && !locked() && !busy();
  async function act<T>(work: () => Promise<T>) {
    if (!writable()) return;
    busy.set(true);
    clear();
    const owner = session.b(), ownerId = owner.localBookId;
    try {
      return await work();
    } catch (e) {
      if (owner === session.b() && ownerId === owner.localBookId) error.set(e instanceof Error ? e.message : "写作资源处理失败");
    } finally {
      busy.set(false);
    }
  }
  async function binding(owner: Book) {
    if (
      !session.ready() ||
      session.failed() ||
      !session.data().books.includes(owner) || session.b() !== owner
    )
      throw Error("目标作品不存在，请重新选择");
    const active = session.b(),
      bookId = owner.localBookId;
    if (!owner.resourceScopeId)
      session.edit(() => {
        owner.resourceScopeId = crypto.randomUUID();
      });
    // A resource lives in a separate file. Its binding must survive a
    // restart before that file can claim the resource ID.
    const id = owner.resourceScopeId,
      saved = await session.repo.drain();
    if (
      !id ||
      saved.primary !== "saved" ||
      saved.copy === "failed" ||
      session.failed()
    )
      throw Error("作品绑定未保存，请先重试保存，再提交资源");
    if (
      !session.ready() ||
      saved.revision !== session.repo.current() ||
      session.b() !== active ||
      !session.data().books.includes(owner) ||
      owner.localBookId !== bookId ||
      owner.resourceScopeId !== id
    )
      throw Error("目标作品已变化，请重新选择");
    return id;
  }
  async function commit(next: Row[]) {
    try {
      await store!.save(next);
    } catch (e) {
      locked.set(true);
      invalidate();
      throw e;
    }
    rows.set(next);
    invalidate();
  }
  async function replace(old: Row | null, row: Row) {
    if (!inScope(row) || (old && !sorted().includes(old))) throw Error("资源已变化，请重新载入");
    await commit(
      old ? rows().map((r) => (r === old ? row : r)) : [row, ...rows()],
    );
    return row;
  }
  function save(value: unknown, prior: Row | null) {
    return act(async () => {
      const origin = session.b(), originId = origin.localBookId;
      if (prior && !sorted().includes(prior)) throw Error("请重新选择当前作品的资源");
      const input = normalizeResourceInput(value);
      if (prior && prior.current.scope !== input.scope &&
          [prior.current.scope,input.scope].includes("book"))
        throw Error("作品私有资源请在对应范围另建，避免带出历史版本");
      const owner = session
        .data()
        .books.find((b) => String(b.localBookId) === input.bookId);
      if (input.scope === "book" && owner !== session.b()) throw Error("请选择目标作品");
      const row = saveMaterial(
        input,
        prior ?? undefined,
        owner ? await binding(owner) : undefined,
      );
      await replace(prior, row);
      if (origin === session.b() && originId === origin.localBookId) notice.set("已保存资源 · 第 " + row.current.version + " 版");
      return row;
    });
  }
  function change(prior: Row, operation: ResourceAction) {
    return act(async () => replace(prior, reviseResource(prior, operation)));
  }
  function importPacket() {
    return act(async () => {
      const owner = session.b();
      const input = await disk!.pick();
      if (!input) return;
      if (!input.file || !input.name.toLowerCase().endsWith(".json"))
        throw Error("请选择写作资源 JSON 文件");
      if ((input.file.size ?? 0) > limit) throw Error("资源包不能超过 12 MB");
      const raw = await input.file.text();
      if (new TextEncoder().encode(raw).length > limit)
        throw Error("资源包不能超过 12 MB");
      if (owner !== session.b()) throw Error("当前作品已切换，请重新选择文件");
      let data: unknown;
      try {
        data = JSON.parse(raw.replace(/^\uFEFF/, ""));
      } catch {
        throw Error("无法解析资源包 JSON");
      }
      const incoming = parseResourcePacket(data, String(owner.localBookId));
      const ids = new Set(rows().map((r) => r.id)),
        added: Row[] = [];
      let scope: string | undefined;
      for (const { input, id } of incoming) {
        if (ids.has(id)) continue;
        ids.add(id);
        if (input.scope === "book" && !scope) scope = await binding(owner);
        added.push(
          saveMaterial(
            input,
            undefined,
            input.scope === "book" ? scope : undefined,
            id,
          ),
        );
      }
      if (owner !== session.b()) return;
      if (added.length) await commit([...added, ...rows()]);
      if (owner !== session.b()) return;
      notice.set(
        "导入 " +
          added.length +
          " 条，已存在 " +
          (incoming.length - added.length) +
          " 条。导入内容均待人工核对。",
      );
    });
  }
  function exportPacket() {
    return act(async () => {
      if (!sorted().length) return;
      const text = resourcePacket(sorted());
      if (!disk!.dataDir) {
        packet.set(text);
        notice.set("可复制下方内容保存为写作资源.json");
        return;
      }
      const owner = session.b();
      const path = disk!.dataDir + "/写作资源-" + Date.now() + ".json";
      await disk!.atomic(path, text);
      if (owner !== session.b()) return;
      notice.set("已导出 " + path);
      await disk!.reveal(path).catch(() => {});
    });
  }
  return {
    sorted,
    rows: sorted,
    owner: session.b,
    allowed,
    cards,
    projection,
    matchesTag: (card: Card, term: string) =>
      labels.get(card)?.some((tag) => ("#" + tag).toLowerCase().includes(term)),
    load,
    busy,
    locked,
    writable,
    error,
    notice,
    packet,
    clear,
    save,
    change,
    importPacket,
    exportPacket,
  };
}
