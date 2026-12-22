import { computed, effect, signal } from "nsh";
import { digest } from "../exchange/archive";
import { recycledChapters } from "../core/recycle";
import {
  clearLearning,
  sampleOptions,
  rankPairs,
  personalPassages,
  type EditPair,
} from "../core/proseSamples";
import type { WritingResource } from "../core/piResources";
import type { Session } from "./session";

type Chapter = ReturnType<Session["c"]>;
const hash = (text: string) => digest(new TextEncoder().encode(text));
export function createProseSamples(
  session: Session,
  resources: () => WritingResource[],
  through: () => number,
  query: () => string,
) {
  const { b, data, edit, failed, ready } = session;
  let owner = b();
  let position = through();
  const removing = signal<EditPair | "all" | "passage" | null>(null),
    show = signal(false),
    message = signal("");
  const passage = signal<{ chapter: Chapter; body: string } | null>(null),
    text = signal("");
  const preview = signal("");
  const active = () => b() === owner && ready() && !failed();
  const chapter = () => b().chapters[through() - 1];
  const options = computed(() => sampleOptions(b(), data().books, resources()));
  const list = computed(() =>
    b().learnEdits
      ? b().chapters.flatMap((c, i) =>
          (c.editPairs ?? []).map((pair) => ({ c, no: i + 1, pair })),
        )
      : [],
  );
  function reset() {
    removing.set(null);
    passage.set(null);
    message.set("");
    text.set("");
    preview.set("");
  }
  effect(() => {
    const current = b(),
      no = through();
    if (current === owner && position === no) return;
    position = no;
    if (current !== owner) {
      owner = current;
      show.set(false);
    }
    reset();
  });
  function learn() {
    if (!active()) return;
    reset();
    if (b().learnEdits) return removing.set("all");
    edit(() => {
      b().sampleKey ??= crypto.randomUUID();
      b().learnEdits = true;
    });
  }
  function remove() {
    const item = removing();
    if (!item || !active()) return;
    const c = chapter();
    edit(() => {
      if (item === "all") clearLearning(b(), recycledChapters(b()));
      else if (item === "passage" && c) delete c.authorPassage;
      else {
        const row = list().find((r) => r.pair === item);
        if (row) row.c.editPairs = row.c.editPairs!.filter((p) => p !== item);
      }
    });
    reset();
  }
  function choose(value: string) {
    if (
      !active() ||
      (value && value !== "direct" && !options().some((o) => o.value === value))
    )
      return;
    reset();
    edit(() => {
      b().sampleChoice = value || undefined;
    });
  }
  function start() {
    const c = chapter();
    if (!active() || !c || b().studySource) return;
    reset();
    passage.set({ chapter: c, body: c.body });
    text.set(Array.from(c.body.trim()).slice(0, 1200).join(""));
  }
  function save() {
    const source = passage(),
      c = chapter(),
      excerpt = text().trim();
    if (
      !active() ||
      !source ||
      !c ||
      source.chapter !== c ||
      source.body !== c.body ||
      b().studySource
    )
      return;
    if (
      !excerpt ||
      Array.from(excerpt).length > 1200 ||
      !c.body.includes(excerpt)
    )
      return message.set("请逐字选取本章正文中的连续片段，最多 1200 字。");
    edit(() => {
      b().sampleKey ??= crypto.randomUUID();
      c.authorPassage = { text: excerpt, stamp: hash(c.body) };
    });
    reset();
    message.set("已保存本章范文");
  }
  function content() {
    const choice = b().sampleChoice;
    const own = { ...b(), chapters: b().chapters.slice(0, through()) };
    const pairs = rankPairs(
      list()
        .filter((r) => r.no <= through())
        .map((r) => r.pair),
      query(),
    ).slice(0, 3);
    const author = personalPassages(own, hash);
    let external: string[] = [];
    if (choice && choice !== "direct") {
      const item = options().find((o) => o.value === choice),
        book = item?.book;
      if (book)
        external = [
          ...personalPassages(book, hash),
          ...rankPairs(
            book.learnEdits
              ? book.chapters.flatMap((c) => c.editPairs ?? [])
              : [],
            "",
          ).map((p) => p.after),
        ].slice(0, 3);
      else if (item?.material) external = [item.material.content];
      if (!external.length) throw Error("所选范文已失效，请重新选择。");
    }
    if (!pairs.length && !author.length && !external.length)
      throw Error("暂无符合当前章节范围的范例。");
    return JSON.stringify(
      {
        使用范围: "仅参考表达方式，不沿用范文情节和人物。",
        本书手改例: pairs.map((p) => ({ 修改前: p.before, 作者改为: p.after })),
        本书范文: author,
        外部范文: external,
      },
      null,
      2,
    );
  }
  function inspect() {
    reset();
    try {
      preview.set(content());
    } catch (e) {
      message.set(e instanceof Error ? e.message : "请重新选择范文。");
    }
  }
  function verify() {
    try {
      if (active() && preview() && preview() === content()) return preview();
    } catch {}
    reset();
    message.set("范例已变化，请重新预览。");
    return "";
  }
  return {
    options,
    list,
    show,
    removing,
    preview,
    message,
    learn,
    remove,
    choose,
    passage,
    text,
    start,
    save,
    inspect,
    verify,
    reset,
    chapter,
  };
}
