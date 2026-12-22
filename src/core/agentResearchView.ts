import { taskSummary } from "./researchPlan.ts";
import type { ResearchTask } from "./researchTask.ts";
import type { AgentTaskView } from "./agentTasks.ts";

export function researchView(t: ResearchTask): AgentTaskView {
  const {
    id,
    thread,
    created,
    title,
    scope,
    kind,
    error,
    status,
    continuedAt,
    continueSkipped,
  } = t;
  const { done, total, statusText } = taskSummary(t);
  const complete = status === "completed",
    active = status === "running" || status === "pausing";
  const finished = complete || status === "cancelled",
    analysis = kind === "breakdown";
  const current = analysis
    ? done === total
      ? "正在汇总拆书报告"
      : (t.chapters.find((c) => !c.output)?.title ?? "")
    : "正在提炼文风技能";
  return {
    id,
    thread,
    created,
    title,
    scope,
    kind,
    status,
    statusLabel: statusText,
    active,
    error,
    percent: complete ? 100 : Math.min(99, Math.round((done * 100) / total)),
    numbers: [done + " / " + total + " 章"],
    current: active ? current : "",
    hint:
      complete && continueSkipped && !continuedAt
        ? "没有自动接着说，" + continueSkipped
        : "",
    summaryTitle: "结果",
    summary: complete
      ? [analysis ? "已生成拆书报告" : "已生成技能「" + t.skillName + "」"]
      : [],
    autoContinue: t.autoContinue !== false,
    continuedAt,
    continueSkipped,
    actions: {
      pause: status === "running",
      resume: status === "paused" || status === "failed",
      retry: status === "failed",
      cancel: !finished,
      autoContinue: !finished,
      continueNow: complete && !!continueSkipped && !continuedAt,
    },
    result: complete
      ? {
          kind: analysis ? "report" : "skill",
          id,
          label: analysis ? "查看拆书报告" : "查看技能",
        }
      : null,
    cancelTitle: analysis ? "取消拆书" : "取消文风蒸馏",
    cancelText: "已完成的结果会保留，未完成的部分停止生成。",
  };
}
export function researchEventMessage(t: ResearchTask) {
  if (t.status !== "completed") return null;
  return [
    "《" +
      t.title +
      "》" +
      t.scope +
      (t.kind === "breakdown"
        ? "的拆书报告已生成。"
        : "的文风蒸馏已完成，已生成技能「" + t.skillName + "」。"),
    t.kind === "breakdown"
      ? "请用 read_breakdown 读取任务 " +
        t.id +
        " 的范围报告；只读已生成的分析，不要请求原文。区分分析判断、原文事实和可借鉴的写法。"
      : "",
    "本次范围共 " +
      t.chapters.length +
      " 章。请用一两句话向作者说明结果和下一步建议，不要启动新任务。",
  ].join("");
}
