import { signal } from "nsh";
import { DeclinedRequest } from "../core/providers";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Card } from "../core/cards";
import {
  isRichReference,
  simpleReference,
  editReference,
  referenceText,
  referencePlain,
  referencePrompt,
} from "../core/referenceTreeText";
import {escapeHtml} from "../core/referenceTreeHtml";
export function createReferenceTreeAI(
  s: Session,
  run: Services["runLocal"],
  model: () => string,
  active: () => Card | undefined,
  notice: { set: (msg: string) => void },
  pin: (card: Card) => void,
) {
  const preview = signal<{
    owner: ReturnType<Session["b"]>;
    card: Card;
    code: string;
    before: string;
    text: string;
    messages?: import("../core/prompts/resolve").PromptMessages;
    temperature?: number;
  } | null>(null);
  const result = signal(""),
    busy = signal(false);
  const undoable = signal<{
    card: Card;
    old: string;
    next: string;
    nextPlain?: boolean;
    plain?: boolean;
  } | null>(null);
  let controller: AbortController | undefined;
  const canUndo = () => {
    const u = undoable();
    return (
      !!u &&
      u.card === active() &&
      u.card.content === u.next &&
      u.card.material?.plainHtml === u.nextPlain
    );
  };
  const ready = (card: Card) =>
    s.ready() &&
    !s.failed() &&
    active() === card &&
    !card.removed &&
    s.provenance.allowed(s.b(), card);
  function reset() {
    controller?.abort();
    controller = undefined;
    busy.set(false);
    result.set("");
    preview.set(null);
  }
  function prepare() {
    const card = active();
    if (!card || busy()) return;
    reset();
    notice.set("");
    if (!ready(card)) return notice.set("请先核对原始资料或检查保存状态");
    if (card.kind === "大纲" && !referenceText(card).trim())
      return notice.set("请输入大纲内容后再润色");
    const code = model().trim();
    if (!code) return notice.set("请先在模型管理中选择文本模型");
    const prompt = referencePrompt(card, s.data().promptEdits);
    if (prompt.text.length > 60000)
      return notice.set("内容超过 60000 字符，请精简后重试");
    preview.set({
      owner: s.b(),
      card,
      code,
      before: JSON.stringify(card),
      ...prompt,
    });
  }
  function valid(p: NonNullable<ReturnType<typeof preview>>) {
    if (p !== preview()) return false;
    const next = referencePrompt(p.card, s.data().promptEdits);
    if (
      s.b() === p.owner &&
      ready(p.card) &&
      JSON.stringify(p.card) === p.before &&
      model().trim() === p.code &&
      next.text === p.text &&
      next.messages?.system === p.messages?.system &&
      p.temperature === next.temperature
    )
      return true;
    reset();
    notice.set("资料、作品或模型已变化，请重新预览");
    return false;
  }
  async function generate() {
    const p = preview();
    if (!p || busy() || !valid(p)) return;
    const current = (controller = new AbortController());
    const timeout = setTimeout(() => current.abort(), 90000);
    busy.set(true);
    notice.set("");
    try {
      const r = await run(p.code, p.messages?.user ?? p.text, "自定义", {
        ...(p.messages ? {system: p.messages.system, workflowScene: "参考面板润色"} : {}),
        signal: current.signal,
        temperature: p.temperature,
      });
      if (controller !== current || !valid(p)) return;
      current.signal.throwIfAborted();
      const text = referencePlain(
        r.output
          .trim()
          .replace(/^```(?:html)?\s*/i, "")
          .replace(/\s*```$/, ""),
      ).trim();
      if (!text) throw Error();
      result.set(text);
    } catch (e) {
      if (current === controller)
        notice.set(
          e instanceof DeclinedRequest
            ? "已取消云端请求"
            : current.signal.aborted
              ? "模型请求超时，请重试"
              : "未收到有效内容，请重试",
        );
    } finally {
      clearTimeout(timeout);
      if (current === controller) {
        controller = undefined;
        busy.set(false);
      }
    }
  }
  const append=()=>!!preview()&&!simpleReference(preview()!.card);
  function apply() {
    const p = preview(),
      next = result();
    if (!p || !next || !valid(p)) return;
    const c = p.card;
    const copy={...c,material:{...c.material}};
    if (append()) {
      copy.content+=next.split("\n").map(s=>"<p>"+(escapeHtml(s)||"<br>")+"</p>").join("");
    } else if (!editReference(copy,next)) {
      notice.set("无法保留原格式，请复制结果后手动修改");
      return;
    }
    const nextPlain=!isRichReference(copy);
    undoable.set({
      card: c,
      old: c.content,
      plain: c.material?.plainHtml,
      next: copy.content, nextPlain,
    });
    s.edit(() => {
      pin(c);
      c.content = copy.content;
      (c.material ??= {}).plainHtml = nextPlain;
    });
    reset();
    notice.set("");
  }
  function undo() {
    const u = undoable();
    if (!u || !canUndo() || !ready(u.card)) return;
    s.edit(() => {
      u.card.content = u.old;
      (u.card.material ??= {}).plainHtml = u.plain;
    });
    undoable.set(null);
    notice.set("");
  }
  return {
    preview,
    prepare,
    busy,
    generate,
    result,
    apply,
    append,
    reset,
    canUndo,
    undo,
  };
}
