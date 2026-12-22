import { cleanup, effect, signal } from "nsh";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { createAssistant } from "./assistant";
import { inlinePrompt, type InlineAction } from "../core/prompts/inlineRewrite";
import { DeclinedRequest } from "../core/providers";
import type { BeginRewrite } from "./rewriteReview";
import type { Run } from "../core/writing";
import type { Card } from "../core/cards";

type Command =
  | "润色"
  | "扩写"
  | "纠错"
  | "去AI味"
  | { character: Card }
  | { instruction: string };
export function createInlineRewrite(
  session: Session,
  assistant: ReturnType<typeof createAssistant>,
  stream: Services["streamLocal"],
  model: () => string,
  show: (run: Run, begin: BeginRewrite) => boolean,
  begin: BeginRewrite,
) {
  const { ready, b, data, access } = session;
  const { selection } = assistant;
  const status = signal(""),
    text = signal(""),
    running = signal(false);
  let current: AbortController | undefined;
  let same: () => boolean = () => false;
  function discard(message = "") {
    const controller = current;
    current = undefined;
    same = () => false;
    controller?.abort();
    running.set(false);
    text.set("");
    status.set(message);
  }
  cleanup(() => discard());
  effect(() => {
    if (running() && !same()) discard("正文或选区已变动，请重新选择");
  });
  async function generate(command: Command) {
    const range = selection.current();
    if (running() || !ready() || access.actionLocked() || !range) return;
    const { chapter, body, start, end } = range;
    const owner = b(),
      rich = chapter.rich,
      edited = chapter.edited;
    if (!body.slice(start, end).trim())
      return status.set("请先选中需要处理的文本");
    const code = model().trim();
    if (!code)
      return status.set(
        "还没有可用模型，请先到「模型管理」添加并启用一个文本模型",
      );
    let action: InlineAction;
    if (typeof command === "string")
      action = command === "去AI味" ? { action: "deai" } : command;
    else if ("character" in command) {
      const card = command.character;
      if (!assistant.voices().includes(card))
        return status.set("请重新选择可用的人物");
      action = {
        action: "voice",
        name: card.title,
        voice: card.character?.voice ?? "",
      };
    } else {
      if (!command.instruction.trim()) return status.set("请输入要执行的指令");
      action = { action: "custom", instruction: command.instruction.trim() };
    }
    discard();
    same = () => {
      const live = selection.current();
      return (
        ready() &&
        owner === b() &&
        live?.chapter === chapter &&
        live.start === start &&
        live.end === end &&
        live.body === body &&
        chapter.rich === rich &&
        chapter.edited === edited &&
        !access.actionLocked()
      );
    };
    const request = new AbortController();
    current = request;
    running.set(true);
    const timer = setTimeout(() => {
      if (current === request) discard("生成超时，请重试");
    }, 90000);
    try {
      const { input, options, task } = inlinePrompt(
        data().promptEdits,
        action,
        range,
      );
      const answer = await stream(
        code,
        input,
        (v) => {
          if (current === request && same()) text.set(v);
        },
        request.signal,
        options,
      );
      if (current !== request) return;
      if (!same()) return discard("正文或选区已变动，请重新选择");
      const output = answer.output.trim();
      if (!output) return discard("AI 暂无返回内容");
      if (output === body.slice(start, end))
        return discard("改写结果与原文相同");
      running.set(false);
      if (!show({ ...answer, output, task, applied: false }, begin))
        discard("选区或排版已变化，未改动原文");
    } catch (e) {
      if (current === request)
        discard(
          e instanceof DeclinedRequest
            ? "已取消云端请求"
            : "AI 处理失败，请检查模型与连接",
        );
    } finally {
      clearTimeout(timer);
      if (current === request) {
        current = undefined;
        running.set(false);
      }
    }
  }
  return {
    generate,
    discard,
    running,
    status,
    text,
    stop: () => discard("已停止，本次结果未应用"),
  };
}
