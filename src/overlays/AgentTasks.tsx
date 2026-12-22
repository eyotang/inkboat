import { View, Text, signal, computed, effect } from "nsh";
import { Button } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { AgentTaskAction, AgentTaskView } from "../core/agentTasks";
import { taskSummary } from "../core/researchPlan";
import type { ResearchReview } from "../state/researchTasks";
import { AgentTaskPane, type TaskProps } from "./AgentTaskPane";
import { AgentBatchSteps } from "./AgentBatch";
import { ResearchResult, ResearchTask } from "./ResearchTask";

const ink = "text-sm leading-6 text-[#241f1b] dark:text-[#f6eddf]";
const muted = "text-[13px] leading-5 text-[#655e56] dark:text-[#c4baad]";
const warning = "text-sm leading-5 text-[#a42e23] dark:text-[#ffbdac]";
const row = "flex-row gap-2 flex-wrap items-center";
const kindLabel = {
  batch: "批量写作",
  cover: "封面",
  breakdown: "拆书",
  distillation: "文风蒸馏",
};
const commands = { pause: "暂停任务", resume: "继续任务", cancel: "取消任务" };
export function TaskControlReview(p: {
  view: AgentTaskView;
  action: AgentTaskAction;
  accept: () => void;
  cancel: () => void;
  disabled?: boolean;
}) {
  const cancel = () => p.action === "cancel";
  const label = () =>
    cancel() ? p.view.cancelTitle : "确认" + commands[p.action];
  return (
    <View class="p-3 rounded-lg gap-2 border border-[#98775e55] bg-[#fefff8] dark:bg-[#292522]">
      <Text class={"font-bold " + ink}>
        {kindLabel[p.view.kind]} · 《{p.view.title}》
      </Text>
      <Text class={muted}>
        {p.view.scope} · {p.view.statusLabel}
      </Text>
      <Text class={ink}>
        {cancel()
          ? p.view.cancelText
          : p.action === "pause"
            ? "暂停当前任务，保留已经完成的结果。"
            : "按原任务范围继续，原有内容保留。"}
      </Text>
      <View class={row}>
        <Action
          compact
          disabled={p.disabled}
          tone={cancel() ? "destructive" : "primary"}
          label={label()}
          run={p.accept}
        />
        <Action compact disabled={p.disabled} label="返回" run={p.cancel} />
      </View>
    </View>
  );
}
function badge(view: AgentTaskView) {
  if (view.status === "completed")
    return "bg-[#e6f1e7] text-[#2f6b3c] dark:bg-[#27452c] dark:text-[#cce5d1]";
  if (view.active || view.status === "waiting")
    return "bg-[#f1e3df] text-[#7a3028] dark:bg-[#603931] dark:text-[#ffdbce]";
  return "bg-[#8874621c] text-[#655e56] dark:text-[#dfd3c1]";
}
function TaskCard(p: TaskProps & { view: AgentTaskView }) {
  const { app, pane } = p,
    m = app.studio;
  const owner = app.session.b(),
    thread = m.threadId(),
    id = p.view.id;
  const initial = p.view;
  const t = () => pane.find(id) ?? initial;
  const current = () =>
    owner === app.session.b() &&
    thread === m.threadId() &&
    pane.find(id)?.kind === initial.kind;
  const local = () => t().kind === "breakdown" || t().kind === "distillation";
  const research = () =>
    local()
      ? m.research.list(app.session.b(), m.threadId()).find((x) => x.id === id)
      : undefined;
  const summary = computed(() =>
    research() ? taskSummary(research()!) : undefined,
  );
  const busy = signal(false),
    error = signal(""),
    expanded = signal(false);
  const active = computed(() => t().status);
  const confirmation = signal<{
    status: string;
    research?: ResearchReview;
  } | null>(null);
  const asking = () =>
    confirmation()?.status === active() ? confirmation() : null;
  effect(() => {
    if (confirmation() && !asking()) confirmation.set(null);
  });
  const opened = () => pane.opened()?.id === id;
  const percent = () => Math.min(100, Math.max(0, Math.round(t().percent)));
  async function guard(fn: () => unknown) {
    if (!current() || busy()) return;
    busy.set(true);
    error.set("");
    try {
      await fn();
    } catch (e) {
      error.set(e instanceof Error ? e.message : "任务状态已变化，请重新核对");
    } finally {
      busy.set(false);
    }
  }
  function control(action: AgentTaskAction) {
    confirmation.set(null);
    if (!t().actions[action]) return;
    void guard(() => m.tasks.control(owner, thread, id, action));
  }
  function choose(action: AgentTaskAction) {
    if (!current() || !t().actions[action]) return;
    if (research()) {
      try {
        const review = m.research.prepare(
          owner,
          thread,
          research()!.model,
          "control_task",
          { taskId: id, action },
        );
        confirmation.set({ status: active(), research: review });
      } catch (e) {
        error.set(e instanceof Error ? e.message : "请重新核对任务范围");
      }
    } else if (action === "cancel") confirmation.set({ status: active() });
    else control(action);
  }
  const operation = (action: AgentTaskAction) =>
    t().actions[action] ? (
      <Action
        compact
        testID={"task-" + id + "-" + action}
        label={
          local()
            ? commands[action]
            : action === "pause"
              ? "暂停"
              : action === "cancel"
                ? "取消"
                : t().actions.retry
                  ? "重试"
                  : "继续"
        }
        tone={action === "resume" ? "primary" : undefined}
        disabled={busy()}
        run={() => choose(action)}
      />
    ) : null;
  return (
    <View
      class="my-3.5 pt-4 px-[18px] pb-3.5 gap-2 rounded-xl border border-[#ddd9d1] bg-[#fcfbf7] dark:border-[#62564a] dark:bg-[#2b2823]"
      testID={"agent-task-" + id}
      role="region"
      accessibilityLabel={kindLabel[t().kind] + "任务"}
    >
      <View class="flex-row items-start gap-2.5">
        <Text class={"flex-1 font-bold " + ink}>
          《{t().title}》 · {t().scope}
        </Text>
        <Text
          role="status"
          class={"text-xs rounded-full px-2.5 py-0.5 " + badge(t())}
        >
          {t().statusLabel}
        </Text>
      </View>
      <View
        class="mt-1 h-1.5 rounded-full bg-[#241f1b14] dark:bg-[#92847133] overflow-hidden"
        role="progressbar"
        accessibilityLabel={"已完成 " + percent() + "%"}
        accessibilityValue={{ min: 0, max: 100, now: percent() }}
      >
        <View
          class="h-1.5 rounded-full"
          style={{
            width: (percent() + "%") as `${number}%`,
            backgroundColor: "#7a3028",
          }}
        />
      </View>
      {summary() ? (
        <View class="gap-1">
          <Text class={muted}>
            本机模型 {summary()!.model} · 已确认 {summary()!.total} 章
          </Text>
          <Text class={muted}>
            {summary()!.statusText}
            {t().kind === "breakdown"
              ? " · " + summary()!.done + " / " + summary()!.total + " 章"
              : ""}
          </Text>
          {t().kind === "distillation" && summary()!.savedSteps ? (
            <Text class={muted}>
              已保存 {summary()!.savedSteps} 个生成步骤 · {summary()!.done} /{" "}
              {summary()!.total} 章
            </Text>
          ) : null}
        </View>
      ) : null}
      {!local() && t().numbers.length ? (
        <View class={row}>
          {t().numbers.map((value) => (
            <Text class={muted}>{value}</Text>
          ))}
        </View>
      ) : null}
      {t().active && t().current ? (
        <View class="flex-row gap-1.5 items-center">
          <Glyph name="hourglassHalf" size={11} />
          <Text class={muted + " flex-1"} role="status">
            {t().current}
          </Text>
        </View>
      ) : t().hint ? (
        <Text class={muted}>{t().hint}</Text>
      ) : null}
      {t().error ? <Text class={warning}>{t().error}</Text> : null}
      {t().status === "completed" && t().summary.length ? (
        <View class="gap-1">
          <Text class={"font-bold " + ink}>{t().summaryTitle}</Text>
          {t().summary.map((text) => (
            <Text class={ink}>{text}</Text>
          ))}
        </View>
      ) : null}
      {t().kind === "batch" ? <AgentBatchSteps app={app} view={t()} /> : null}
      <View class={row}>
        {research() ? (
          <Action
            compact
            label={expanded() ? "收起任务" : "查看任务"}
            selected={expanded()}
            run={() => expanded.set(!expanded())}
          />
        ) : null}
        {operation("pause")}
        {operation("resume")}
        {operation("cancel")}
        {t().actions.autoContinue ? (
          <Button
            class={
              "flex-row items-center gap-1.5 h-8 rounded px-1 hover:bg-[#977b5b16]" +
              feedback
            }
            testID={"task-auto-" + id}
            role="checkbox"
            accessibilityState={{ checked: !!t().autoContinue }}
            disabled={busy()}
            accessibilityLabel="完成后自动让 Agent 接着说"
            onPress={() =>
              guard(() =>
                m.tasks.setAutoContinue(owner, thread, id, !t().autoContinue),
              )
            }
          >
            <View
              class={
                "w-4 h-4 rounded border border-[#a68d79] items-center justify-center" +
                (t().autoContinue ? " bg-[#7a3028]" : "")
              }
            >
              {t().autoContinue ? (
                <Glyph name="check" size={10} color="#ffffff" />
              ) : null}
            </View>
            <Text class={muted}>完成后自动让 Agent 接着说</Text>
          </Button>
        ) : null}
        {t().actions.continueNow ? (
          <Action
            compact
            tone="primary"
            label="让 Agent 接着说"
            disabled={
              busy() || m.busy() || !!m.agent.preview() || !!m.preview()
            }
            run={() => guard(() => m.tasks.continueNow(owner, thread, id))}
          />
        ) : null}
        {t().result ? (
          <Action
            compact
            testID={"task-result-" + id}
            label={
              opened()
                ? pane.split
                  ? "已在右侧打开"
                  : "收起结果"
                : t().result!.label
            }
            selected={opened()}
            run={() => pane.open(t())}
          />
        ) : null}
      </View>
      {asking()?.research ? (
        <ResearchTask
          review={asking()!.research!}
          accept={() => control(asking()!.research!.action!)}
          cancel={() => confirmation.set(null)}
        />
      ) : asking() ? (
        <TaskControlReview
          view={t()}
          action="cancel"
          accept={() => control("cancel")}
          cancel={() => confirmation.set(null)}
        />
      ) : null}
      {error() ? (
        <Text role="alert" class={warning}>
          {error()}
        </Text>
      ) : null}
      {expanded() && research() ? <ResearchResult app={app} task={research()!} /> : null}
      {opened() && !pane.split ? <AgentTaskPane app={app} pane={pane} /> : null}
    </View>
  );
}

export function AgentTasks(p: TaskProps) {
  const { app, pane } = p;
  const all = signal(false);
  // Preserve open details, confirmation and pagination while progress updates.
  const list = computed(() => {
    const rows = pane.views();
    return rows
      .filter(
        (v, i) =>
          all() ||
          v.active ||
          v.status === "waiting" ||
          v.id === pane.opened()?.id ||
          i >= rows.length - 3,
      )
      .map((v) => v.id)
      .join("|");
  });
  return (
    <View class="gap-2">
      {list()
        .split("|")
        .filter(Boolean)
        .map((id) => (
          <TaskCard app={app} pane={pane} view={pane.find(id)!} />
        ))}
      {pane.views().length > 3 ? (
        <Action
          compact
          label={all() ? "收起历史任务" : "查看全部任务"}
          run={() => all.set(!all())}
        />
      ) : null}
      {app.studio.tasks.message() ? (
        <Text class={muted} role="status">
          {app.studio.tasks.message()}
        </Text>
      ) : null}
    </View>
  );
}
