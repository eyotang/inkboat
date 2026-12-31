import { isRemote, DeclinedRequest } from "../core/providers";
import { createSelection } from "./selection";
import {
  selectionPrompt,
  toolPrompt,
  type RewriteAction,
} from "../core/prompts/writing";
import { promptOverride } from "../core/prompts/resolve";
import type { Card } from "../core/cards";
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
  const prepared = new WeakSet<ReturnType<typeof b>>();
  const templateDraft = () => {
    revision();
    return prepared.has(b());
  };
  const temperature = () => {
    revision();
    return temperatures.get(b());
  };
  const idea = Object.assign(
    () => {
      revision();
      return drafts.get(b()) ?? "";
    },
    {
      set: (value: string, sampling?: number, fromTemplate?: boolean) => {
        if (!value || fromTemplate === false) prepared.delete(b());
        else if (fromTemplate) prepared.add(b());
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
      s.run.turn?.removed ||
      s.run.turn?.skill ||
      s.run.turn?.newChapter ||
      s.run.turn?.paused
    )
      return null;
    return s.run;
  }
  effect(() => {
    if (selected() && !activeRun()) review(null);
  });
  let generating = false;
  function review(r: Run | null) {
    if (
      r &&
      (!b().runs.includes(r) ||
        r.turn?.removed ||
        r.turn?.material ||
        r.turn?.creation ||
        r.turn?.skill ||
        r.turn?.newChapter ||
        r.turn?.paused)
    )
      return;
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
  const rankSystem = () =>
    promptOverride(data().promptEdits, "rank-report", "system")?.text;
  const voices = () =>
    b().cards.filter(
      (card) =>
        card.kind === "角色" &&
        !card.removed &&
        card.title.trim() &&
        session.provenance.allowed(b(), card),
    );
  function generateSelection(
    action: "deai" | "voice" | "custom",
    arg?: { character?: Card; instruction?: string },
  ) {
    if (
      !ready() ||
      session.access.actionLocked() ||
      !idea().trim() ||
      templateDraft()
    )
      return;
    if (!model().trim()) return workflowStatus.set("请先选择文本模型");
    const character = arg?.character;
    const instruction = arg?.instruction?.trim();
    if (action === "voice") {
      if (!character || !voices().includes(character))
        return workflowStatus.set("请重新选择可用的人物");
      return generate("自定义", "", {
        action,
        name: character.title,
        voice: character.character?.voice ?? "",
      });
    }
    if (action === "custom") {
      if (!instruction) return workflowStatus.set("请输入要执行的指令");
      return generate("自定义", "", { action, instruction });
    }
    return generate("自定义", "", { action });
  }
  async function generate(
    task: Task = "章纲",
    brief = "",
    rewrite?: RewriteAction,
  ) {
    if (generating || !ready()) return;
    generating = true;
    const owner = b();
    const target = task === "榜单解读" ? null : selection.target(idea());
    review(null);
    workflowStatus.set("生成中");
    try {
      const sampling = task === "自定义" ? temperature() : undefined;
      const edits = data().promptEdits;
      // Never append a chapter, a title, or the assistant's unrelated draft.
      // In particular a manually rendered template is already complete.
      const ranking = task === "榜单解读" ? rankSystem() : undefined;
      const editPrompt = selectionPrompt(edits, task, rewrite);
      const input = task === "榜单解读" ? brief : idea();
      const useScene = !templateDraft() && !!input.trim();
      const tool = useScene ? toolPrompt(edits, task, input) : undefined;
      const scene = useScene ? editPrompt : undefined;
      const sceneTemperature = sampling ?? editPrompt?.temperature;
      const result = await runLocal(
        model(),
        scene ? "【选中文本】\n" + input : (tool?.input ?? input),
        task,
        tool?.options ??
          scene ??
          (ranking
            ? { system: ranking }
            : sceneTemperature === undefined
              ? undefined
              : { temperature: sceneTemperature }),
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
    } catch (error) {
      workflowStatus.set(
        error instanceof DeclinedRequest
          ? "已取消云端请求"
          : isRemote(model())
            ? "未能生成，请检查云端模型、密钥与返回格式"
            : "未能生成，请检查本机 Ollama、已下载的本地模型、输入及返回格式",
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
      (!notes && session.access.actionLocked()) ||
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
    if (!session.canChangeBook()) return;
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
    generate: (task?: Task, brief?: string) => generate(task, brief),
    generateSelection,
    rankSystem,
    voices,
    templateDraft,
    acceptText,
    adopt,
  };
}
