import { signal } from "nsh";
import { attach, brief, enqueue, result, unchanged } from "../core/queue";
import { snapshot, write } from "../core/library";
import type { Session } from "./session";
import type { Services } from "./ports";
export function createQueue(
  { b, data, edit, ready, failed, repo }: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  const busy = signal(false);
  const message = signal("");
  const pending = () => b().chapters.filter((c) => c.step);
  const next = () => pending()[0];
  const output = () => (next() ? result(b(), next()) : undefined);
  function start() {
    if (busy() || failed() || next()) return;
    edit(() => enqueue(b()));
    message.set(next() ? "" : "没有空白纯文本章节");
  }
  async function generate() {
    const owner = b(),
      c = next();
    if (busy() || failed() || !ready() || !c || !unchanged(c) || c.step?.key)
      return;
    const step = c.step,
      chosen = model();
    busy.set(true);
    message.set("");
    try {
      const saved = await repo.drain();
      if (
        saved.primary !== "saved" ||
        saved.copy === "failed" ||
        saved.revision !== repo.current() ||
        !ready() ||
        b() !== owner ||
        next() !== c ||
        c.step !== step ||
        !unchanged(c)
      ) {
        message.set("断点未保存或章节已变更，请核对后重试");
        return;
      }
      const r = await run(chosen, brief(c), "正文");
      if (
        !ready() ||
        !data().books.includes(owner) ||
        !owner.chapters.includes(c) ||
        c.step !== step
      )
        throw Error();
      edit(() => attach(owner, c, r));
      if (b() !== owner) message.set("结果已留在发起作品，切回查看");
    } catch {
      message.set("生成失败，检查模型后可从断点重试");
    } finally {
      busy.set(false);
    }
  }
  function advance(accept: boolean) {
    const owner = b(),
      c = next(),
      r = output();
    if (!ready() || failed() || busy() || !c) return;
    if (accept && (!r || !unchanged(c))) return;
    edit(() => {
      if (accept && r) {
        snapshot(c);
        write(c, r.output, new Date(), true);
        owner.index = owner.chapters.indexOf(c);
        r.applied = true;
      }
      c.step = null;
    });
    message.set(next() ? "" : "本批已结束");
  }
  return {
    start,
    pending,
    next,
    output,
    message,
    busy,
    generate,
    advance,
    valid: () => !!next() && unchanged(next()),
    preview: () => (next() ? brief(next()) : ""),
  };
}
