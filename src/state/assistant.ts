import { createSelection } from "./selection";
import type { Services } from "./ports";
import { signal, effect } from "nsh";
import { usage, parseOutline, type Run, type Task } from "../core/writing";
import { snapshot, book, chapter, write } from "../core/library";

import type { Session } from "./session";
import type { Navigation } from "./navigation";
export function createAssistant(
  session: Session,
  { enter, panel }: Navigation,
  runLocal: Services["runLocal"],
) {
  const { ready, b, c, data, edit } = session;
  const selection = createSelection(session);
  const model = signal(""),
    revision = signal(0),
    workflowStatus = signal("");
  // Prompt drafts stay in memory and are scoped to their book.
  const drafts = new WeakMap<ReturnType<typeof b>, string>();
  const temperatures = new WeakMap<ReturnType<typeof b>, number>();
  const temperature = () => { revision(); return temperatures.get(b()); };
  const idea = Object.assign(
    () => {
      revision();
      return drafts.get(b()) ?? "";
    },
    {
      set: (value: string, sampling?: number) => {
        if (sampling === undefined || !value) temperatures.delete(b());
        else temperatures.set(b(), sampling);
        drafts.set(b(), value);
        revision.set(revision() + 1);
      },
    },
  );
  const proposal = signal<{ name: string; titles: string[] } | null>(null);
  const selected = signal<{
    book: ReturnType<typeof b>;
    id: number;
    run: Run;
    thread?: string;
  } | null>(null);
  function activeRun() {
    const s = selected();
    if (
      !s ||
      s.book !== b() ||
      s.id !== b().localBookId ||
      !b().runs.includes(s.run) ||
      s.thread !== s.run.turn?.thread ||
      s.run.turn?.removed
    )
      return null;
    return s.run;
  }
  effect(() => {
    if (selected() && !activeRun()) review(null);
  });
  let generating = false;
  function review(r: Run | null) {
    if (r && (!b().runs.includes(r) || r.turn?.removed)) return;
    selected.set(
      r
        ? { book: b(), id: b().localBookId, run: r, thread: r.turn?.thread }
        : null,
    );
    workflowStatus.set(r?.output ?? "");
    try {
      proposal.set(
        r?.task === "章纲" && !r.applied ? parseOutline(r.output) : null,
      );
    } catch {
      proposal.set(null);
      workflowStatus.set("无法解析保存的章纲");
    }
  }
  async function generate(task: Task = "章纲", brief = "") {
    if (generating || !ready()) return;
    generating = true;
    const owner = b();
    const target = task === "榜单解读" ? null : selection.target(idea());
    review(null);
    workflowStatus.set("生成中");
    try {
      const sampling = task === "自定义" ? temperature() : undefined;
      const result = await runLocal(
        model(),
        task === "榜单解读" ? brief : idea(),
        task,
        sampling === undefined ? undefined : { temperature: sampling },
      );
      if (task === "章纲") parseOutline(result.output);
      if (!ready() || !data().books.includes(owner)) throw Error();
      edit(() => {
        owner.runs ??= [];
        owner.runs.unshift(result);
      });
      selection.remember(result, target);
      if (owner === b()) review(result);
      else workflowStatus.set("已保存在发起作品的工作流历史中");
    } catch {
      workflowStatus.set(
        "未能生成，请检查本机 Ollama、已下载的本地模型、输入及返回格式",
      );
    } finally {
      generating = false;
    }
  }
  function acceptText(notes: boolean) {
    const run = activeRun();
    if (
      !run ||
      run.revision ||
      run.stepId ||
      run.applied ||
      !b().runs?.includes(run) ||
      !ready()
    )
      return;
    edit(() => {
      if (notes) b().notes = [b().notes, run.output].filter(Boolean).join("\n");
      else {
        snapshot(c());
        write(
          c(),
          [c().body, run.output].filter(Boolean).join("\n"),
          new Date(),
          true,
        );
      }
      run.applied = true;
    });
    review(null);
    panel.set(false);
  }
  function adopt() {
    const result = proposal();
    const run = activeRun();
    if (!result || !ready() || !run || run.applied || !b().runs?.includes(run))
      return;
    edit(() => {
      run.applied = true;
      data().index =
        data().books.push({
          ...book(1),
          name: result.name,
          chapters: result.titles.map((title, i) => ({
            ...chapter(i + 1),
            title,
          })),
        }) - 1;
    });
    review(null);
    enter();
  }

  return {
    model,
    idea,
    temperature,
    totals: () => usage(b().runs),
    workflowStatus: () => (selected() && !activeRun() ? "" : workflowStatus()),
    proposal: () =>
      activeRun() && b().runs.includes(activeRun()!) ? proposal() : null,
    selection,
    applySelection: () => {
      if (selection.replace(activeRun())) {
        review(null);
        panel.set(false);
        enter();
      }
    },
    activeRun,
    review,
    generate,
    acceptText,
    adopt,
  };
}
