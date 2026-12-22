import { hasAgentBatch } from "../core/agentBatch.ts";
import { signal } from "nsh";
import { createBatch } from "./batch";
import {
  attach,
  brief,
  enqueue,
  result,
  unchanged,
  planned,
} from "../core/queue";
import { snapshot, write } from "../core/library";
import { isUnfinished } from "../core/workflowTask";
import type { Session } from "./session";
import type { Services } from "./ports";
export function createQueue(
  session: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  const { b, data, edit, ready, failed, repo } = session;
  const busy = signal(false);
  const message = signal("");
  const pending = () =>
    b()
      .chapters.filter((c) => c.step)
      .sort((a, b) => (a.step?.order ?? 0) - (b.step?.order ?? 0));
  const next = () => pending()[0];
  const after = () => pending()[1];
  const automatic = () => isUnfinished(b().workflow) || hasAgentBatch(b());
  const batch = createBatch(
    session,
    model,
    () => automatic() || busy() || !!next(),
    generate,
  );
  const canContinue = () =>
    !!next() &&
    !!after() &&
    ((!!next().step?.goal && !!after().step?.goal) ||
      (!!planned(next(), b().prosePlan) &&
        !!planned(after(), b().prosePlan))) &&
    unchanged(after()) &&
    !after().step?.key &&
    !!model().trim();
  const output = () => (next() ? result(b(), next()) : undefined);
  function start() {
    if (automatic()) return message.set("请先完成或停止自动生文");
    if (busy() || failed() || next() || batch.planning()) return;
    edit(() => enqueue(b()));
    message.set(next() ? "" : "没有空白纯文本章节");
  }
  const tail = () =>
    output()
      ?.output.slice(-600)
      .replace(/^[\uDC00-\uDFFF]/, "");
  async function generate(previous?: string) {
    const owner = b(),
      c = next();
    if (
      automatic() ||
      busy() ||
      failed() ||
      !ready() ||
      !c ||
      !unchanged(c) ||
      c.step?.key
    )
      return;
    const step = c.step,
      chosen = model(),
      input = brief(c, previous, owner.prosePlan);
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
        model() !== chosen ||
        next() !== c ||
        c.step !== step ||
        input !== brief(c, previous, owner.prosePlan) ||
        !unchanged(c)
      ) {
        message.set("断点未保存或章节已变更，请核对后重试");
        return;
      }
      const r = await run(chosen, input, "正文");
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
  function advance(accept: boolean, more = false, includeTail = false) {
    const owner = b(),
      c = next(),
      r = output();
    if (automatic() || !ready() || failed() || busy() || !c) return;
    if (accept && (!r || !unchanged(c))) return;
    if (more && (!accept || !canContinue())) return;
    const previous = includeTail ? tail() : undefined;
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
    if (more) void generate(previous);
  }
  return {
    batch,
    planning: batch.planning,
    plan: batch.plan,
    model,
    canContinue,
    tail,
    following: () => (after() ? brief(after(), undefined, b().prosePlan) : ""),
    start,
    pending,
    next,
    output,
    message,
    busy,
    generate: () => generate(),
    advance,
    valid: () => !!next() && unchanged(next()),
    preview: () => (next() ? brief(next(), undefined, b().prosePlan) : ""),
  };
}
