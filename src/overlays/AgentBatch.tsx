import { View, Text, signal, effect } from "nsh";
import { Action } from "../ui/Action";
import { hasAgentBatch } from "../core/agentBatch";
import { destination } from "../core/providers";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";
import type { AgentTaskView } from "../core/agentTasks";

const row = "flex-row gap-2 flex-wrap items-center";
const ink = "text-sm leading-5 text-[#382f27] dark:text-[#f6e9da]";
const muted = "text-xs leading-5 text-[#716658] dark:text-[#dacdbd]";
const warn = "text-sm text-[#a62e21] dark:text-[#ffb9a0]";

export function AgentBatchStart(p: { app: ApplicationState; run: Run }) {
  const { app, run } = p,
    m = app.studio;
  const preview = signal(false),
    pending = signal(false),
    error = signal("");
  const owner = app.session.b(),
    thread = m.threadId();
  const supported = () =>
    owner === app.session.b() &&
    thread === m.threadId() &&
    m.history().includes(run) &&
    !hasAgentBatch(owner);
  const changed = () => app.models.scenes.chat.resolve() !== run.model;
  const blocked = () =>
    pending() ||
    m.busy() ||
    !!m.agent.preview() ||
    !!m.preview() ||
    app.closing.composing() ||
    !app.session.ready() ||
    app.session.failed();
  async function begin() {
    if (!supported() || blocked() || changed()) return;
    pending.set(true);
    error.set("");
    try {
      await m.startBatch(run);
      preview.set(false);
    } catch (e) {
      error.set(e instanceof Error ? e.message : "批量写作暂不可用");
    } finally {
      pending.set(false);
    }
  }
  return (
    <View class="gap-2">
      <View class={row}>
        <Action
          compact
          label="编辑这份连写计划"
          run={() => app.queue.plan(run.batchGoals)}
        />
        {supported() ? (
          <Action
            compact
            label="按此计划批量写作"
            selected={preview()}
            disabled={blocked()}
            run={() => {
              error.set("");
              preview.set(!preview());
            }}
          />
        ) : null}
      </View>
      {preview() && supported() ? (
        <View
          class="gap-2 p-3 rounded-lg border border-[#9b866d55] bg-[#9878590f]"
          testID="batchStartPreview"
        >
          <Text class={"font-bold " + ink}>
            批量写作 · 《{owner.name}》 · {run.batchGoals?.length} 章
          </Text>
          <Text class={muted}>
            {run.agentMode === "pi" ? "Pi" : "工具对话"} · {run.model} ·{" "}
            {destination(run.model)}
          </Text>
          {run.batchScope ? (
            <Text class={muted}>写作范围 · {run.batchScope}</Text>
          ) : null}
          {run.batchStyle ? (
            <Text class={muted}>采用文风 · {run.batchStyle}</Text>
          ) : null}
          {(run.batchGoals ?? []).map((goal, index) => (
            <Text class={ink}>
              第 {index + 1} 章 · {goal}
            </Text>
          ))}
          <Text class={muted}>
            逐章发送本书目录、上下文与目标，允许读取本书资料。每章正文先存为候选，你采用后才写下一章。云端请求逐次核对。
          </Text>
          <Text class={muted}>完成后自动接着说，可在任务卡关闭。</Text>
          {changed() ? (
            <Text class={warn}>
              当前对话模型已切换，请恢复提案模型或重新生成计划。
            </Text>
          ) : null}
          {error() ? <Text class={warn}>{error()}</Text> : null}
          <View class={row}>
            <Action
              label="确认批量写作"
              tone="primary"
              disabled={blocked() || changed()}
              run={begin}
            />
            <Action
              label="取消批量写作计划"
              disabled={pending()}
              run={() => preview.set(false)}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function AgentBatchSteps(p: {
  app: ApplicationState;
  view: AgentTaskView;
}) {
  const app = p.app,
    m = app.studio;
  const owner = app.session.b(),
    thread = m.threadId();
  const task = () =>
    app.session
      .b()
      .agentBatches?.find(
        (t) => t.id === p.view.id && t.thread === m.threadId(),
      );
  const labels = {
    pending: "待写",
    writing: "正在写",
    review: "待采用",
    done: "已采用",
    skipped: "已跳过",
  };
  const open = signal(false),
    skip = signal<number | null>(null),
    error = signal("");
  const canSkip = () =>
    p.view.status === "waiting" &&
    task()?.status === "waiting" &&
    task()?.waitingReason === "no_draft";
  effect(() => {
    if (skip() !== null && (!canSkip() || task()?.cursor !== skip()))
      skip.set(null);
  });
  async function confirm() {
    if (
      !canSkip() ||
      owner !== app.session.b() ||
      thread !== m.threadId() ||
      task()?.cursor !== skip()
    )
      return;
    skip.set(null);
    error.set("");
    try {
      await m.agentBatch.skip(owner, thread, p.view.id);
    } catch (e) {
      error.set(e instanceof Error ? e.message : "任务已变化，请重新核对。");
    }
  }
  return (
    <View class="gap-2">
      <View class={row}>
        <Action
          compact
          label={open() ? "收起连写进度" : "查看连写进度"}
          selected={open()}
          run={() => open.set(!open())}
        />
        {canSkip() ? (
          <Action
            compact
            label="跳过本章"
            run={() => skip.set(task()!.cursor)}
          />
        ) : null}
      </View>
      {open()
        ? (task()?.steps ?? []).map((step) => (
            <View class="flex-row gap-2">
              <Text class={ink + " flex-1"}>
                {step.index + 1}. {step.goal}
              </Text>
              <Text class={muted}>{labels[step.status]}</Text>
            </View>
          ))
        : null}
      {canSkip() && skip() === task()?.cursor ? (
        <View class="gap-2">
          <Text class={warn}>
            跳过第 {task()!.cursor + 1} 章的目标，已采用的正文保留。
          </Text>
          <View class={row}>
            <Action compact label="确认跳过" tone="danger" run={confirm} />
            <Action compact label="返回" run={() => skip.set(null)} />
          </View>
        </View>
      ) : null}
      {error() ? <Text class={warn}>{error()}</Text> : null}
    </View>
  );
}
