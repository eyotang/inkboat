import { signal, effect } from "nsh";
import { blank, batchGoals } from "../core/queue";
import { volumeOrder, chapter } from "../core/library";
import type { Session } from "./session";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Plan = {
  book: Book;
  model: string;
  version: number;
  volume: string;
  rows: { target: Chapter; added: boolean; goal: string }[];
};

export function createBatch(
  session: Session,
  model: () => string,
  blocked: () => boolean,
  generate: () => Promise<void>,
) {
  const { ready, failed, b, edit, repo } = session;
  const text = signal(""),
    owner = signal<Book | null>(null),
    error = signal("");
  const preview = signal<Plan | null>(null);
  const planning = () => !!owner() && owner() === b();
  function clear() {
    owner.set(null);
    text.set("");
    error.set("");
    preview.set(null);
  }
  function change(s: string) {
    text.set(s);
    error.set("");
    preview.set(null);
  }
  function plan(goals: string[] = []) {
    if (!ready() || failed() || blocked() || planning()) return;
    owner.set(b());
    change(goals.join("\n"));
  }
  effect(() => {
    if (owner() && owner() !== b()) {
      clear();
      return;
    }
    const p = preview();
    if (p && (p.model !== model() || p.version !== repo.current())) {
      preview.set(null);
      error.set("作品或模型已变化，请重新预览");
    }
  });
  function check() {
    if (!planning() || blocked() || !ready() || failed()) return;
    const target = b(),
      chosen = model();
    if (
      !chosen.trim() ||
      chosen.trim() === "[v1]" ||
      /cloud|[\r\n]/i.test(chosen)
    )
      return error.set("请先填写本机正文模型");
    try {
      const goals = batchGoals(
        text()
          .split(/\r?\n/)
          .filter((s) => s.trim())
          .map((goal) => ({ goal })),
      );
      const volume = volumeOrder(target).at(-1) ?? "第一卷";
      const chapters = target.chapters;
      let start = chapters.length;
      while (
        start &&
        chapters[start - 1].volume === volume &&
        blank(chapters[start - 1])
      )
        start--;
      const rows = goals.map((goal, i) => {
        const added = start + i >= chapters.length;
        const target = added
          ? { ...chapter(start + i + 1), volume }
          : chapters[start + i];
        return { target, added, goal };
      });
      error.set("");
      preview.set({
        book: target,
        model: chosen,
        version: repo.current(),
        volume,
        rows,
      });
    } catch (e) {
      error.set(e instanceof Error ? e.message : "请检查目标");
    }
  }
  async function begin() {
    const p = preview();
    if (!p || blocked() || !planning() || !ready() || failed()) return;
    if (
      p.book !== b() ||
      p.model !== model() ||
      p.version !== repo.current() ||
      p.rows.some((r) => !blank(r.target))
    ) {
      preview.set(null);
      error.set("作品或模型已变化，请重新预览");
      return;
    }
    clear();
    edit(() => {
      p.rows.forEach(({ target, added, goal }, i) => {
        if (added) p.book.chapters.push(target);
        target.step = {
          title: target.title,
          volume: target.volume,
          key: "",
          goal,
          order: i + 1,
        };
      });
    });
    await generate();
  }
  return { planning, plan, clear, text, change, preview, error, check, begin };
}
