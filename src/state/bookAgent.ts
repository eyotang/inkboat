import { signal, cleanup, type Signal } from "nsh";
import { batchGoals } from "../core/queue";
import { brief, candidate, createRevisions } from "./revisions";
import { executeBookTool, type ToolStep } from "../core/bookTools";
import { dialogue } from "../core/studio";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { createContext } from "./context";
type Book = ReturnType<Session["b"]>;
type Pending = {
  owner: Book;
  model: string;
  id: string;
  question: string;
  text: string;
  revision: number;
  steps: ToolStep[];
  inputTokens: number;
  outputTokens: number;
};
export function createBookAgent(
  session: Session,
  context: ReturnType<typeof createContext>,
  model: () => string,
  ask: Services["toolChat"],
  question: Signal<string>,
  thread: Signal<string>,
  threadId: () => string,
  busy: Signal<boolean>,
  message: Signal<string>,
) {
  const { ready, b, failed, edit, repo } = session;
  const preview = signal<Pending | null>(null);
  let request: AbortController | undefined;
  function cancel() {
    request?.abort();
    request = undefined;
    if (preview()) message.set("");
    preview.set(null);
  }
  cleanup(cancel);
  function prepare() {
    if (busy() || !ready() || failed()) return;
    cancel();
    if (!ask || !model().trim()) return message.set("请先填写本机模型名");
    if (!question().trim()) return message.set("请先输入本轮问题");
    const id = threadId();
    const text = context.attach(dialogue(b().runs, id, question()));
    if (text.length > 60000)
      return message.set("本次输入超过 60000 字符，请分段处理");
    message.set("");
    preview.set({
      owner: b(),
      revision: repo.current(),
      id,
      text,
      model: model(),
      question: question(),
      steps: [],
      inputTokens: 0,
      outputTokens: 0,
    });
  }
  function resultFor(p: Pending, call: ToolStep["call"]) {
    return call.name === "write_prose"
      ? brief(p.owner, p.revision, p.steps, call, p.question)
      : executeBookTool(p.owner, context.cards(), call, p.revision);
  }
  function valid(p: Pending) {
    return (
      ready() &&
      !failed() &&
      b() === p.owner &&
      p.id === threadId() &&
      p.model === model() &&
      question() === p.question &&
      p.revision === repo.current() &&
      p.text === context.attach(dialogue(b().runs, p.id, p.question)) &&
      p.steps.every((s) => s.result === resultFor(p, s.call))
    );
  }
  async function confirm() {
    const p = preview();
    if (!p || !ask || busy()) return;
    try {
      if (!valid(p)) throw Error();
    } catch {
      cancel();
      message.set("作品或问题已变化，请重新预览");
      return;
    }
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 90000);
    busy.set(true);
    message.set("正在请求本机模型");
    try {
      const reply = await ask(p.model, p.text, p.steps, controller.signal);
      if (request !== controller) return;
      if (controller.signal.aborted || !valid(p)) throw Error();
      const inputTokens = p.inputTokens + reply.inputTokens,
        outputTokens = p.outputTokens + reply.outputTokens;
      const planning = "call" in reply && reply.call.name === "run_batch";
      if (planning && !p.steps.some((s) => s.call.name === "list_chapters"))
        throw Error();
      const goals = planning ? batchGoals(reply.call.args.steps) : undefined;
      if ("call" in reply && !planning && reply.call.name !== "save_draft") {
        const call = reply.call;
        const result = resultFor(p, call);
        if (
          p.steps.some((s) => s.call.name === call.name && s.result === result)
        )
          throw Error();
        preview.set({
          ...p,
          steps: [...p.steps, { call, result }],
          inputTokens,
          outputTokens,
        });
        message.set(
          call.name === "write_prose"
            ? "确认后单独生成候选，原章不变"
            : "结果仅在本机展示，确认后才回传",
        );
        return;
      }
      const last = p.steps.at(-1);
      const draft =
        "call" in reply && !planning
          ? candidate(p.owner, p.revision, p.steps, reply.call, p.question)
          : "answer" in reply && last?.call.name === "write_prose"
            ? candidate(
                p.owner,
                p.revision,
                p.steps,
                last.call,
                p.question,
                reply.answer,
              )
            : undefined;
      const group = p.owner.runs.find((r) => r.turn?.thread === p.id)?.turn
        ?.group;
      thread.set(p.id);
      edit(() => {
        if (draft) draft.chapter.agentKey = draft.revision.key;
        p.owner.runs.unshift({
          task: "写作对话",
          model: p.model,
          revision: draft?.revision,
          batchGoals: goals,
          output:
            "answer" in reply
              ? reply.answer
              : goals
                ? goals.map((line, i) => i + 1 + ". " + line).join("\n")
                : draft!.content,
          applied: false,
          time: Date.now(),
          inputTokens,
          outputTokens,
          turn: { question: p.question, thread: p.id, group },
        });
      });
      context.consume();
      preview.set(null);
      question.set("");
      message.set(draft ? "已保存改稿候选，原文未改动" : "回答已加入本书对话");
    } catch {
      if (request === controller) {
        preview.set(null);
        message.set("工具对话未完成，未写入历史");
      }
    } finally {
      clearTimeout(timeout);
      if (request === controller) request = undefined;
      busy.set(false);
    }
  }
  return {
    prepare,
    preview,
    cancel,
    confirm,
    revisions: createRevisions(session, threadId),
  };
}
