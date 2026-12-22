import { cleanup, effect, signal } from "nsh";
import { rankReportMessages } from "../core/rankReport";
import type { analyzeSources } from "../core/rankAnalysis";
import { EmptyReply } from "../core/writing";
import { DeclinedRequest } from "../core/providers";
import type { createCharts } from "./charts";
import type { createModels } from "./models";
import type { Session } from "./session";
import type { Services } from "./ports";

// One report per open ranking page. Bypass selection, manuscript runs and
// assistant drafts, but use the same model gate, cloud review and usage log.
export function createRankReport(
  m: ReturnType<typeof createCharts>,
  session: Session,
  slots: ReturnType<typeof createModels>["slots"],
  run: Services["runLocal"],
) {
  const text = signal(""),
    notice = signal(""),
    busy = signal(false);
  let active: AbortController | undefined;
  let page = m.visible();
  function cancel() {
    const controller = active;
    active = undefined;
    controller?.abort();
    busy.set(false);
  }
  effect(() => {
    const current = m.visible();
    if (page === current) return;
    page = current;
    cancel();
    text.set("");
    notice.set("");
  });
  cleanup(() => {
    active?.abort();
    active = undefined;
  });
  async function start(analysis: ReturnType<typeof analyzeSources>) {
    if (active || !session.ready()) return;
    const rows = m.visible();
    if (!rows.length) {
      notice.set("当前没有榜单数据，先抓取一次再解读");
      return;
    }
    const controller = new AbortController();
    active = controller;
    busy.set(true);
    notice.set("");
    const valid = () =>
      active === controller && m.visible() === rows && session.ready();
    try {
      await slots.ready;
      if (!valid()) return;
      const model = slots.resolve("text_assist");
      if (!model) {
        notice.set("还没有可用模型：请先到「模型管理」添加并启用一个文本模型");
        return;
      }
      const messages = rankReportMessages(
        session.data().promptEdits,
        {
          rows,
          context: m.analysisSubtitle(),
          metric: m.metric(),
          aggregate: m.all(),
        },
        analysis,
      );
      const reply = await run(model, messages.user, "榜单解读", {
        workflowScene: "榜单趋势解读",
        system: messages.system,
        signal: controller.signal,
        recordBook: { localBookId: 0, name: "榜单风向" },
      });
      if (!valid()) return;
      const output = reply.output.trim();
      if (output) text.set(output);
      else notice.set("AI 未返回解读内容");
    } catch (error) {
      if (
        valid() &&
        !(error instanceof DeclinedRequest) &&
        !controller.signal.aborted
      )
        notice.set(
          error instanceof EmptyReply
            ? "AI 未返回解读内容"
            : "AI 解读失败，请稍后重试",
        );
    } finally {
      if (active === controller) {
        active = undefined;
        busy.set(false);
      }
    }
  }
  return { text, notice, busy, start, cancel, close: () => text.set("") };
}
