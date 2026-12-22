import { SaveAttachment } from "./AgentAttachments";
import type { ApplicationState } from "../state/application";
import { signal, Text, View } from "nsh";
import { Action } from "../ui/Action";
import { estimateResearch, taskSummary } from "../core/researchPlan";
import {
  chapterText,
  parseChapter,
  readJSON,
  reportText,
} from "../core/analysis";
import type { ResearchTask as Task } from "../core/researchTask";
import type { ResearchReview } from "../state/researchTasks";

const row = "flex-row flex-wrap gap-2 items-center";
const title = "text-base font-bold text-[#372d24] dark:text-[#fff6e8]";
const ink = "text-sm text-[#463b32] dark:text-[#f6ecde]";
const muted = "text-xs text-[#716153] dark:text-[#d5c6b6]";
const frame =
  "gap-3 p-4 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622]";
const controls = { pause: "暂停任务", resume: "继续任务", cancel: "取消任务" };
const kind = (t: Task) => (t.kind === "breakdown" ? "拆书" : "文风蒸馏");
function chapters(t: Task, page: number) {
  return t.chapters
    .slice(page * 12, page * 12 + 12)
    .map((c) => "第 " + c.number + " 章 · " + c.title + " · " + c.words + " 字")
    .join("\n");
}
function Range(p: { task: Task }) {
  const page = signal(0);
  return (
    <View class="gap-1">
      <Text class={muted}>{chapters(p.task, page())}</Text>
      {p.task.chapters.length > 12 ? (
        <View class={row}>
          <Action
            compact
            label="上一页目录"
            disabled={page() === 0}
            run={() => page.set(page() - 1)}
          />
          <Text class={muted}>
            {page() + 1} / {Math.ceil(p.task.chapters.length / 12)}
          </Text>
          <Action
            compact
            label="下一页目录"
            disabled={(page() + 1) * 12 >= p.task.chapters.length}
            run={() => page.set(page() + 1)}
          />
        </View>
      ) : null}
    </View>
  );
}
export function ResearchTask(p: {
  review: ResearchReview;
  accept: (reanalyze?: boolean) => void;
  cancel: () => void;
}) {
  const t = p.review.task,
    action = p.review.action,
    distilling = t.kind === "distillation";
  const fresh = signal(p.review.reanalyze);
  const reused = t.chapters.filter((c) => c.reused).length;
  const count = () => t.chapters.length - (fresh() ? 0 : reused);
  const cost = () => {
    const { tokens, min, max } = estimateResearch(t, fresh());
    return (
      "估算约 " +
      tokens +
      " tokens · " +
      min +
      " 至 " +
      max +
      " 分钟，实际用时取决于本机模型"
    );
  };
  return (
    <View class={frame}>
      <Text class={title}>
        {action
          ? "确认" + controls[action]
          : distilling
            ? "确认文风蒸馏范围"
            : "确认拆书范围"}
      </Text>
      <Text class={ink}>
        《{t.title}》 · {t.scope} · {t.chapters.length} 章
      </Text>
      <Text class={muted}>
        {"attachmentId" in t.target ? "本会话附件" : "已导入参考书"} · 本机模型{" "}
        {t.model}
      </Text>
      {action ? (
        <Text class={ink}>
          {action === "cancel"
            ? "停止后无法继续，已完成的分析保留。"
            : action === "pause"
              ? "保存当前片段后暂停，稍后可继续。"
              : "沿用原模型和范围，从已保存的位置继续。"}
        </Text>
      ) : (
        <>
          <Range task={t} />
          <Text class={muted}>完成后自动接着说，可在任务卡关闭。</Text>
          {distilling ? (
            <Text class={ink}>
              校准集 {t.calibration} 章 · 完成后向本书添加技能「{t.skillName}
              」，包含样本原文与出处。
            </Text>
          ) : (
            <>
              <Text class={ink}>
                已有 {reused} 章分析 · 本次生成 {count()} 章及所选范围的总结
              </Text>
              {reused ? (
                <View class={row}>
                  <Action
                    compact
                    label="沿用已有分析"
                    selected={!fresh()}
                    run={() => fresh.set(false)}
                  />
                  <Action
                    compact
                    label="重新拆解所选章节"
                    selected={fresh()}
                    run={() => fresh.set(true)}
                  />
                </View>
              ) : null}
            </>
          )}
          <Text class={muted}>{cost()}</Text>
        </>
      )}
      {!action || action === "resume" ? (
        <Text class={muted}>
          确认后将所选原文和分析材料分批发送至本机
          127.0.0.1:11434。进度随书库保存，重启后手动继续。
        </Text>
      ) : null}
      <View class={row}>
        <Action
          tone={action === "cancel" ? "destructive" : "primary"}
          label={
            action
              ? "确认" + controls[action]
              : distilling
                ? "开始蒸馏"
                : "开始拆书"
          }
          run={() => p.accept(fresh())}
        />
        <Action label={action ? "返回" : "取消工具对话"} run={p.cancel} />
      </View>
    </View>
  );
}

// Markdown in exported reports is represented by native headings here.
// Keep the number of mounted Text elements bounded for book-length reports.
function AnalysisLines(p: { text: string }) {
  const page = signal(0);
  const rows = () =>
    p.text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  const index = () =>
    Math.min(page(), Math.max(0, Math.ceil(rows().length / 14) - 1));
  return (
    <View class="gap-1">
      {rows()
        .slice(index() * 14, (index() + 1) * 14)
        .map((line) =>
          /^#{1,6}\s/.test(line) ? (
            <Text class="font-bold text-sm text-[#7a4334] dark:text-[#f2c294]">
              {line.replace(/^#+\s+/, "")}
            </Text>
          ) : (
            <Text class={ink}>{line.replace(/^[-*+]\s+/, "")}</Text>
          ),
        )}
      {rows().length > 14 ? (
        <View class={row}>
          <Action
            compact
            label="上页内容"
            disabled={index() === 0}
            run={() => page.set(index() - 1)}
          />
          <Text class={muted}>
            {index() + 1} / {Math.ceil(rows().length / 14)}
          </Text>
          <Action
            compact
            label="下页内容"
            disabled={(index() + 1) * 14 >= rows().length}
            run={() => page.set(index() + 1)}
          />
        </View>
      ) : null}
    </View>
  );
}
export function ResearchResult(p: { task: Task; app: ApplicationState }) {
  const index = signal(0);
  const chapter = () => p.task.chapters[index()];
  const report = () => taskSummary(p.task, true).report;
  return (
    <View class="gap-2">
      <Text class={muted}>任务编号 {p.task.id}</Text>
      {p.task.kind === "breakdown" &&
      "attachmentId" in p.task.target &&
      p.task.thread === p.app.studio.threadId() ? (
        <SaveAttachment
          files={p.app.studio.attachments}
          file={p.task.target.attachmentId}
          revision={p.task.target.revision}
          disabled={p.app.studio.busy()}
        />
      ) : null}
      {p.task.kind === "breakdown" ? (
        <>
          <View class={row}>
            <Action
              compact
              label="上一章分析"
              disabled={index() === 0}
              run={() => index.set(index() - 1)}
            />
            <Text class={muted}>
              {index() + 1} / {p.task.chapters.length}
            </Text>
            <Action
              compact
              label="下一章分析"
              disabled={index() + 1 >= p.task.chapters.length}
              run={() => index.set(index() + 1)}
            />
          </View>
          <Text class={ink}>
            第 {chapter().number} 章 · {chapter().title}
            {chapter().reused ? " · 已复用" : ""}
          </Text>
          {chapter().output ? (
            <AnalysisLines
              text={chapterText(
                parseChapter(readJSON(chapter().output!), chapter().lines),
              )}
            />
          ) : (
            <Text class={ink}>尚未完成这一章</Text>
          )}
          {report() ? (
            <>
              <Text class={title}>{p.task.scope}总结</Text>
              <AnalysisLines text={reportText(report()!)} />
            </>
          ) : null}
        </>
      ) : (
        <>
          <Text class={ink}>
            技能「{p.task.skillName}」 · 校准集 {p.task.calibration} 章
          </Text>
          <Text class={muted}>
            {p.task.status === "completed"
              ? "已添加至本书技能库"
              : "已保存 " + (p.task.cache?.length ?? 0) + " 个生成步骤"}
          </Text>
          <Range task={p.task} />
        </>
      )}
    </View>
  );
}
