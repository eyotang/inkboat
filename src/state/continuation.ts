import { completionCharacters } from "../core/prompts/completionCharacters";
import { cleanup, effect, signal } from "nsh";
import { snapshot } from "../core/library";
import { DeclinedRequest } from "../core/providers";
import { editorPrompt } from "../core/prompts/writing";
import { applyCredit, replacement, rewriteCredit } from "../core/rewriteReview";
import type { Run } from "../core/writing";
import type { BeginRewrite } from "./rewriteReview";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Selection } from "./selection";

type Editor = {
  begin: BeginRewrite;
  checkParagraphs(): void;
  scroll(): number;
  move(at: number, viewport?: number): void;
};

// Both a Tab acceptance and a streaming shortcut use one editor transaction.
// The stream reader reports cumulative text. Rebuild from the original range
// so a split paragraph cannot consume or restyle the text after the caret.
export function createContinuation(
  session: Session,
  selection: Selection,
  stream: Services["streamLocal"],
  model: () => string,
  blocked: () => boolean,
  cancelGhost: () => void,
) {
  const { c, b, ready, access } = session;
  const busy = signal(false),
    notice = signal("");
  let host: Editor | undefined, request: AbortController | undefined;
  let timer: number | undefined;
  let valid: () => boolean = () => false;
  function hint(text: string) {
    clearTimeout(timer);
    notice.set(text);
    if (text) timer = setTimeout(() => notice.set(""), 3000);
  }
  function stop(message = "") {
    const controller = request;
    request = undefined;
    valid = () => false;
    busy.set(false);
    controller?.abort();
    hint(message);
  }
  const editable = () =>
    !!host &&
    ready() &&
    !session.failed() &&
    !blocked() &&
    !access.actionLocked();
  function transaction(at: number, viewport?: number) {
    const editor = host!,
      target = c(),
      owner = b();
    const { body, rich, formatted } = target;
    const before = { body, rich, formatted };
    const now = new Date();
    let credit = rewriteCredit("", "", now),
      output = "";
    const step = editor.begin((undo) => {
      applyCredit(target, credit, !undo);
      if (viewport === undefined) return;
      // A Tab edit replaces the native document. A history replay needs
      // the corresponding caret and viewport after the new view mounts.
      requestAnimationFrame(() => {
        if (host !== editor || b() !== owner || c() !== target || !editable())
          return;
        if (
          target.body !==
          (undo ? body : body.slice(0, at) + output + body.slice(at))
        )
          return;
        editor.move(undo ? at : at + output.length, viewport);
      });
    });
    const current = () =>
      host === editor &&
      editable() &&
      b() === owner &&
      c() === target &&
      step.current();
    function apply(raw: string) {
      const next = raw.replace(/\r\n?/g, "\n");
      if (!current() || !next.startsWith(output) || next.includes("\0"))
        return false;
      if (output === next) return true;
      const draft = replacement(before, at, at, next);
      if (!draft) return false;
      const total = rewriteCredit(body, draft.body, now);
      const firstBreak =
        !target.body.includes("\n") && draft.body.includes("\n");
      const saved = step.save(() => {
        if (!output)
          snapshot(
            target,
            "续写前快照",
            now.getTime(),
            session.data().preferences.copies,
          );
        Object.assign(target, draft, { edited: Date.now(), listen: 0 });
        applyCredit(
          target,
          {
            day: total.day,
            all: total.all - credit.all,
            text: total.text - credit.text,
          },
          true,
        );
        credit = total;
        output = next;
      });
      if (!saved) return false;
      const end = at + output.length;
      selection.mark({ start: end, end });
      if (firstBreak) editor.checkParagraphs();
      return true;
    }
    function finish(run: Run) {
      if (!current() || !output) return;
      session.edit(() =>
        owner.runs.unshift({ ...run, output, applied: true, task: "续写" }),
      );
      const end = at + output.length;
      requestAnimationFrame(() => {
        if (current() && selection.caret()?.start === end)
          editor.move(end, viewport);
      });
      return end;
    }
    return { apply, current, finish, inserted: () => !!output };
  }
  function accept(at: number, run: Run) {
    if (!editable() || busy()) return;
    const edit = transaction(at, host!.scroll());
    if (edit.apply(run.output)) return edit.finish(run);
  }
  const interrupted = "正文有改动，续写已停在当前进度";
  async function trigger() {
    if (!editable()) return;
    stop();
    cancelGhost();
    if (selection.selected()) return selection.showMenu();
    const chapter = c(),
      at = selection.caret()?.start ?? chapter.body.length;
    const context = chapter.body.slice(Math.max(0, at - 400), at);
    const characters = completionCharacters(
      b().cards,
      [context, chapter.title, chapter.prosePlan?.summary].join("\n"),
    );
    const prompt = editorPrompt(
      session.data().promptEdits,
      context,
      chapter,
      true,
      characters,
    );
    if (!prompt) return hint("请先输入内容或选中文本后再触发 AI");
    const code = model();
    if (!code)
      return hint("还没有可用模型：请先到「模型管理」添加并启用一个文本模型");
    const edit = transaction(at);
    const ctrl = new AbortController();
    request = ctrl;
    valid = () => edit.current() && model() === code;
    busy.set(true);
    const timeout = setTimeout(() => {
      if (request === ctrl) stop("生成超时，已停止续写");
    }, 90000);
    try {
      const run = await stream(
        code,
        prompt.input,
        (value) => {
          if (request !== ctrl) return;
          if (!valid() || !edit.apply(value)) stop(interrupted);
        },
        ctrl.signal,
        prompt.options,
      );
      if (request !== ctrl) return;
      if (!run.output.trim()) return stop("AI 暂无返回内容");
      if (!valid() || !edit.apply(run.output)) return stop(interrupted);
      edit.finish(run);
      stop();
    } catch (err) {
      if (request === ctrl)
        stop(
          err instanceof DeclinedRequest
            ? "已取消云端请求"
            : edit.inserted()
              ? "续写中断，已保留收到的正文"
              : "AI 处理失败，请检查模型与连接",
        );
    } finally {
      clearTimeout(timeout);
    }
  }
  effect(() => {
    if (busy() && !valid()) stop(interrupted);
  });
  cleanup(() => stop());
  return {
    trigger,
    accept,
    stop,
    busy,
    notice,
    attach(editor: Editor) {
      host = editor;
      return () => {
        if (host === editor) {
          host = undefined;
          stop();
        }
      };
    },
  };
}
