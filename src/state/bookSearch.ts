import { signal, computed } from "nsh";
import {
  queryURL,
  citation,
  entryKey,
  addEntries,
  findEntries,
  parseCatalogue,
  type BookRecord,
  type BookQuery,
} from "../core/bookSearch";
import type { Desktop } from "../persistence/ports";
import type { Session } from "./session";
import type { Services } from "./ports";

type Query = { q: BookQuery; page: number };
type Results = Query & { rows: BookRecord[]; total: number };
export function createBookSearch(
  session: Session,
  disk: Desktop,
  lookup: Services["searchBooks"],
) {
  const title = signal(""),
    author = signal(""),
    review = signal<Query | null>(null),
    result = signal<Results | null>(null),
    notice = signal(""),
    error = signal(""),
    busy = signal(false),
    localLimit = signal(12),
    pending = signal<BookRecord[]>([]),
    removing = signal<BookRecord | null>(null);
  const saved = () => session.data().bibliography ?? [];
  const query = () => ({ title: title().trim(), author: author().trim() });
  const local = computed(() => findEntries(saved(), query()));
  const writable = () => session.ready() && !session.failed();
  const cache = new Map<string, { time: number; result: Results }>();
  let request: AbortController | undefined,
    rev = 0,
    last = 0;
  function cancel() {
    rev++;
    request?.abort();
    request = undefined;
    busy.set(false);
    review.set(null);
    pending.set([]);
    removing.set(null);
    error.set("");
    notice.set("");
  }
  function localOnly() {
    cancel();
    result.set(null);
  }
  function change(field: "author" | "title", value: string) {
    cancel();
    result.set(null);
    localLimit.set(12);
    (field === "author" ? author : title).set(value);
  }
  function close() {
    cancel();
    title.set("");
    author.set("");
    result.set(null);
    cache.clear();
    localLimit.set(12);
  }
  function prepare(page = 1) {
    if (busy()) return;
    cancel();
    const q = query();
    try {
      const cached = cache.get(queryURL(q, page));
      if (cached && Date.now() - cached.time < 300000) {
        result.set(cached.result);
        notice.set("显示五分钟内的本机查询缓存");
        return;
      }
      review.set({ q, page });
    } catch {
      error.set("请输入书名或作者，避免使用控制字符");
    }
  }
  async function search() {
    const r = review();
    if (!r || busy()) return;
    if (!lookup) return error.set("当前环境没有联网书目服务，可导入本地书目");
    const url = queryURL(r.q, r.page);
    if (url !== queryURL(query(), r.page)) return cancel();
    if (Date.now() - last < 1100) return error.set("请稍等一秒再查询");
    review.set(null);
    busy.set(true);
    error.set("");
    last = Date.now();
    const task = new AbortController();
    request = task;
    const timeout = setTimeout(() => task.abort(), 12000);
    try {
      const response = await lookup(r.q, r.page, task.signal);
      if (request !== task || task.signal.aborted) return;
      const next = { ...r, ...response };
      if (cache.size >= 10) cache.delete(cache.keys().next().value!);
      cache.set(url, { time: Date.now(), result: next });
      result.set(next);
    } catch (e) {
      if (request === task)
        error.set(
          task.signal.aborted
            ? "书目查询超时，请重试"
            : e instanceof Error && e.message === "rate"
              ? "来源限流，请稍后再试"
              : "书目查询失败，请检查网络后重试，仍可查本地书目",
        );
    } finally {
      clearTimeout(timeout);
      if (request === task) {
        request = undefined;
        busy.set(false);
      }
    }
  }
  async function pick() {
    if (!writable() || busy()) return;
    cancel();
    result.set(null);
    const token = rev,
      owner = session.b();
    busy.set(true);
    try {
      const file = await disk.pick(1024 * 1024);
      if (!file || token !== rev) return;
      if (!file.file || !/\.json$/i.test(file.name)) throw Error();
      const bytes = new Uint8Array(await file.file.arrayBuffer());
      if (bytes.length > 1024 * 1024) throw Error();
      const rows = parseCatalogue(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
      if (token === rev && owner === session.b()) pending.set(rows);
    } catch {
      if (token === rev)
        error.set(
          "请选择 1 MiB 内的书目 JSON，核对书名、作者、来源和版权说明，不支持夹带正文",
        );
    } finally {
      if (token === rev) busy.set(false);
    }
  }
  function save(rows: BookRecord[]) {
    if (!writable() || !rows.length) return;
    try {
      const next = addEntries(saved(), rows);
      const count = next.length - saved().length;
      if (count)
        session.edit(() => {
          session.data().bibliography = next;
        });
      pending.set([]);
      error.set("");
      removing.set(null);
      notice.set(count ? "已加入本地书目 " + count + " 条" : "本地书目已收录");
    } catch {
      error.set("未能添加，请核对书目格式和 1000 条上限");
    }
  }
  function remove(row: BookRecord) {
    if (!writable() || !saved().includes(row)) return;
    if (removing() !== row) return removing.set(row);
    session.edit(() => {
      session.data().bibliography = saved().filter((r) => r !== row);
    });
    removing.set(null);
    notice.set("已移除这条本地书目");
  }
  function reference(row: BookRecord) {
    if (!writable() || session.untouched()) return;
    const content = citation(row),
      owner = session.b();
    if (
      owner.cards.some(
        (c) => c.kind === "参考" && !c.removed && c.content === content,
      )
    )
      return notice.set("当前作品已有此书目");
    session.edit(() =>
      owner.cards.push({
        kind: "参考",
        title: row.title,
        content,
        removed: false,
      }),
    );
    notice.set("已加入当前作品的参考资料");
  }
  return {
    title,
    author,
    review,
    result,
    notice,
    error,
    busy,
    local,
    localLimit,
    pending,
    removing,
    writable,
    prepare,
    search,
    cancel,
    localOnly,
    close,
    change,
    pick,
    save,
    remove,
    reference,
    collected: (row: BookRecord) =>
      saved().some((r) => entryKey(r) === entryKey(row)),
  };
}
